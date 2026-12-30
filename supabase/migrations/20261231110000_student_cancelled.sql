-- Tuition: a class that the student cancelled ('absent') counts toward the fee for a number of classes. One that the teacher
-- cancelled ('cancelled') does not. The function and the view are otherwise as before, with the same permissions.
create or replace function private.count_rounds() returns trigger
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
      from public.attendance where user_id = s.user_id and student_id = s.id and status in ('present', 'absent') and class_on >= s.count_from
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

create or replace view public.class_counts with (security_invoker = true) as
  select s.user_id, s.id as student_id, s.fee_classes as classes, ((s.classes_before + count(a.id)) % s.fee_classes)::integer as taken
  from public.students s
  left join public.attendance a on a.user_id = s.user_id and a.student_id = s.id and a.status in ('present', 'absent') and a.class_on >= s.count_from
  where s.fee_classes is not null
  group by s.user_id, s.id;
