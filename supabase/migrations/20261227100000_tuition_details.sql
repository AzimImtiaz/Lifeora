-- Tuition: contact details, monthly fee status, automatic income, and reports.

alter table public.students rename column contact to phone;
alter table public.students
  add column email text check (char_length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+$'),
  add column guardian_name public.short_text,
  add column guardian_phone public.short_text,
  add column address public.short_text,
  -- 28 at most, so the day exists in every month.
  add column fee_due_day smallint not null default 10 check (fee_due_day between 1 and 28);

-- Fees and payments are in the student's currency, so changing it later would rewrite history.
create function private.keep_student_currency() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.currency <> old.currency and (
    exists (select 1 from public.tuition_dues d where d.user_id = old.user_id and d.student_id = old.id)
    or exists (select 1 from public.tuition_payments p where p.user_id = old.user_id and p.student_id = old.id)
  ) then
    raise exception 'The currency cannot change once a student has fees or payments.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger keep_student_currency before update of currency on public.students
  for each row execute function private.keep_student_currency();

-- Every payment has exactly one matching income entry in Money. It follows edits to the payment,
-- and the foreign key removes it with the payment. Runs with the user's own rights.
create function private.sync_tuition_income() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.transactions (user_id, type, amount, currency, occurred_on, notes, tuition_payment_id)
  select new.user_id, 'income', new.amount, s.currency, new.paid_on, 'Tuition: ' || s.name, new.id
  from public.students s where s.user_id = new.user_id and s.id = new.student_id
  on conflict (user_id, tuition_payment_id) do update
    set amount = excluded.amount, currency = excluded.currency, occurred_on = excluded.occurred_on, notes = excluded.notes;
  return null;
end $$;
create trigger sync_tuition_income after insert or update on public.tuition_payments
  for each row execute function private.sync_tuition_income();

insert into public.transactions (user_id, type, amount, currency, occurred_on, notes, tuition_payment_id)
select p.user_id, 'income', p.amount, s.currency, p.paid_on, 'Tuition: ' || s.name, p.id
from public.tuition_payments p join public.students s on s.user_id = p.user_id and s.id = p.student_id
on conflict (user_id, tuition_payment_id) do nothing;

-- Adds the month's fee for each active student who has one and was not charged yet.
-- Safe to run twice. Returns how many fees were added.
create function public.charge_monthly_fees(for_month date) returns integer
language plpgsql set search_path = '' as $$
declare
  first_day date := date_trunc('month', for_month)::date;
  added integer;
begin
  insert into public.tuition_dues (user_id, student_id, month, amount, due_on)
  select s.user_id, s.id, first_day, s.monthly_fee, first_day + (s.fee_due_day - 1)
  from public.students s
  where s.user_id = (select auth.uid()) and s.active and s.monthly_fee is not null
    and (s.joined_on is null or s.joined_on < first_day + interval '1 month')
  on conflict (user_id, student_id, month) do nothing;
  get diagnostics added = row_count;
  return added;
end $$;
revoke execute on function public.charge_monthly_fees(date) from public, anon;
grant execute on function public.charge_monthly_fees(date) to authenticated;

-- What each monthly fee still needs. A student's payments settle the oldest month first.
create view public.tuition_due_status with (security_invoker = true) as
  select d.user_id, d.id, d.student_id, d.month, d.due_on, d.amount, d.paid, d.amount - d.paid as outstanding
  from (
    select charged.user_id, charged.id, charged.student_id, charged.month, charged.due_on, charged.amount,
      least(charged.amount, greatest(0, coalesce(p.total, 0) - (charged.running - charged.amount))) as paid
    from (
      select user_id, id, student_id, month, due_on, amount::numeric as amount,
        sum(amount) over (partition by user_id, student_id order by month) as running
      from public.tuition_dues
    ) as charged
    left join (select user_id, student_id, sum(amount) as total from public.tuition_payments group by user_id, student_id) p
      on p.user_id = charged.user_id and p.student_id = charged.student_id
  ) as d;

create view public.tuition_income with (security_invoker = true) as
  select p.user_id, date_trunc('month', p.paid_on)::date as month, p.student_id, s.name as student_name, s.currency,
    sum(p.amount) as received, count(*) as payments
  from public.tuition_payments p join public.students s on s.user_id = p.user_id and s.id = p.student_id
  group by p.user_id, date_trunc('month', p.paid_on)::date, p.student_id, s.name, s.currency;

revoke all on public.tuition_due_status, public.tuition_income from public, anon, authenticated;
grant select on public.tuition_due_status, public.tuition_income to authenticated, service_role;
revoke execute on function private.keep_student_currency(), private.sync_tuition_income() from public;
