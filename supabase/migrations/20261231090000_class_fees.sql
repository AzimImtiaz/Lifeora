-- Tuition: a fee for a number of classes, next to the fee for a month.
-- It only adds: every student keeps a monthly fee until the person chooses otherwise, and no fee or payment changes.

alter table public.students
  -- Empty means that the fee is for a month.
  add column fee_classes smallint check (fee_classes between 1 and 100),
  add column count_from date,
  -- Classes of the round that count_from starts in, but that have no entry of their own.
  add column classes_before smallint not null default 0 check (classes_before >= 0),
  add check (fee_classes is null or (count_from is not null and classes_before < fee_classes));

-- A round is a completed number of classes. 0 is a monthly fee. Two rounds can end in one month.
alter table public.tuition_dues
  add column round integer not null default 0 check (round >= 0),
  add column classes smallint check (classes between 1 and 100),
  add check ((round = 0) = (classes is null)),
  drop constraint tuition_dues_user_id_student_id_month_key,
  add unique (user_id, student_id, month, round);

-- Keeps one fee for each completed round, due on the day of its last class. The amount of a round is the student's fee at
-- that moment and stays. A round that is no longer complete loses its fee. Rounds from before count_from are left alone.
-- Payments are never touched. Runs with the user's own rights.
create function private.count_rounds() returns trigger
language plpgsql set search_path = '' as $$
declare
  ids uuid[];
  s record;
  earlier integer;
  ends date[];
begin
  if tg_table_name = 'students' then
    ids := array[new.id];
  else
    select array_agg(distinct student_id) into ids from changed;
  end if;
  -- The lock lets two ticks for one student follow each other.
  for s in
    select id, user_id, monthly_fee, fee_classes, count_from, classes_before from public.students
    where id = any (ids) and fee_classes is not null and monthly_fee is not null order by id for no key update
  loop
    select coalesce(max(round), 0) into earlier from public.tuition_dues
    where user_id = s.user_id and student_id = s.id and round > 0 and due_on < s.count_from;
    select coalesce(array_agg(class_on order by n), '{}') into ends from (
      select class_on, s.classes_before + row_number() over (order by class_on, starts_at nulls last, id) as n
      from public.attendance where user_id = s.user_id and student_id = s.id and status = 'present' and class_on >= s.count_from
    ) as taken where n % s.fee_classes = 0;
    delete from public.tuition_dues where user_id = s.user_id and student_id = s.id and round > earlier + cardinality(ends);
    update public.tuition_dues d set due_on = e.day, month = date_trunc('month', e.day)::date
    from unnest(ends) with ordinality as e (day, n)
    where d.user_id = s.user_id and d.student_id = s.id and d.round = earlier + e.n and d.due_on is distinct from e.day;
    insert into public.tuition_dues (user_id, student_id, month, amount, due_on, round, classes)
    select s.user_id, s.id, date_trunc('month', e.day)::date, s.monthly_fee, e.day, earlier + e.n, s.fee_classes
    from unnest(ends) with ordinality as e (day, n)
    where not exists (select 1 from public.tuition_dues d where d.user_id = s.user_id and d.student_id = s.id and d.round = earlier + e.n);
  end loop;
  return null;
end $$;
create trigger count_rounds after update of monthly_fee, fee_classes, count_from, classes_before on public.students
  for each row execute function private.count_rounds();
create trigger count_rounds_added after insert on public.attendance referencing new table as changed
  for each statement execute function private.count_rounds();
create trigger count_rounds_changed after update on public.attendance referencing new table as changed
  for each statement execute function private.count_rounds();
create trigger count_rounds_removed after delete on public.attendance referencing old table as changed
  for each statement execute function private.count_rounds();

-- A backup brings its classes first, which already adds the fees of their rounds, and then its own fees.
-- The saved fee, with the amount of that time, takes the place of the counted one.
create function private.saved_round_first() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 then
    delete from public.tuition_dues where user_id = new.user_id and student_id = new.student_id and round = new.round;
  end if;
  return new;
end $$;
create trigger saved_round_first before insert on public.tuition_dues
  for each row when (new.round > 0) execute function private.saved_round_first();
revoke execute on function private.count_rounds(), private.saved_round_first() from public;

-- The same as before, without the students whose fee is for a number of classes. Its permissions stay as they are.
create or replace function public.charge_monthly_fees(for_month date) returns integer
language plpgsql set search_path = '' as $$
declare
  first_day date := date_trunc('month', for_month)::date;
  added integer;
begin
  insert into public.tuition_dues (user_id, student_id, month, amount, due_on)
  select s.user_id, s.id, first_day, s.monthly_fee, first_day + (s.fee_due_day - 1)
  from public.students s
  where s.user_id = (select auth.uid()) and s.active and s.monthly_fee is not null and s.fee_classes is null
    and (s.joined_on is null or s.joined_on < first_day + interval '1 month')
  on conflict (user_id, student_id, month, round) do nothing;
  get diagnostics added = row_count;
  return added;
end $$;

-- The same as before, with the rounds. Payments settle the oldest month first, and in it the lowest round.
create or replace view public.tuition_due_status with (security_invoker = true) as
  select d.user_id, d.id, d.student_id, d.month, d.due_on, d.amount, d.paid, d.amount - d.paid as outstanding, d.round, d.classes
  from (
    select charged.user_id, charged.id, charged.student_id, charged.month, charged.due_on, charged.amount, charged.round, charged.classes,
      least(charged.amount, greatest(0, coalesce(p.total, 0) - (charged.running - charged.amount))) as paid
    from (
      select user_id, id, student_id, month, due_on, amount::numeric as amount, round, classes,
        sum(amount) over (partition by user_id, student_id order by month, round) as running
      from public.tuition_dues
    ) as charged
    left join (select user_id, student_id, sum(amount) as total from public.tuition_payments group by user_id, student_id) p
      on p.user_id = charged.user_id and p.student_id = charged.student_id
  ) as d;

-- How far each student is in the round that runs now.
create view public.class_counts with (security_invoker = true) as
  select s.user_id, s.id as student_id, s.fee_classes as classes, ((s.classes_before + count(a.id)) % s.fee_classes)::integer as taken
  from public.students s
  left join public.attendance a on a.user_id = s.user_id and a.student_id = s.id and a.status = 'present' and a.class_on >= s.count_from
  where s.fee_classes is not null
  group by s.user_id, s.id;
revoke all on public.class_counts from public, anon, authenticated;
grant select on public.class_counts to authenticated, service_role;
