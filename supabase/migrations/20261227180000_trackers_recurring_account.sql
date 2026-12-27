-- Tracker summaries, recurring income and expenses, and deleting one's own account.

create view public.tracker_status with (security_invoker = true) as
  select t.user_id, t.id, t.name, t.description, t.category_id, c.name::text as category_name, t.frequency, t.every_days, t.archived, t.position, t.created_at,
    count(r.id)::integer as records, max(r.recorded_on) as last_on
  from public.trackers t
  left join public.tracker_categories c on c.user_id = t.user_id and c.id = t.category_id
  left join public.tracker_records r on r.user_id = t.user_id and r.tracker_id = t.id
  group by t.id, c.name;
revoke all on public.tracker_status from public, anon, authenticated;
grant select on public.tracker_status to authenticated, service_role;

-- A subscription is an expense that repeats. Salaries and other income can repeat too.
alter table public.subscriptions
  add column type text not null default 'expense' check (type in ('income', 'expense')),
  add column payment_method text check (payment_method in ('cash', 'bank', 'mobile_banking')),
  add column notes public.long_text not null default '',
  -- The day of the month to return to, so the 31st does not become the 28th for good after February.
  add column billing_day smallint check (billing_day between 1 and 31),
  add foreign key (user_id, category_id, type) references public.money_categories (user_id, id, type) on delete set null (category_id);
create index on public.subscriptions (user_id, category_id, type);

-- Records one due payment as an income or expense and moves on to the next date, both or neither.
-- expected is the due date the person saw, so pressing twice or on two devices records it once.
create function public.record_recurring(item uuid, expected date, paid_on date) returns date
language plpgsql set search_path = '' as $$
declare
  entry public.subscriptions;
  month date;
  next_on date;
begin
  select * into entry from public.subscriptions s where s.id = item and s.user_id = (select auth.uid()) for update;
  if not found then
    raise exception 'This recurring entry no longer exists.' using errcode = '23514';
  end if;
  if not entry.active or entry.next_due_on is null or entry.next_due_on is distinct from expected then
    raise exception 'This payment was already recorded or changed. The list shows the current state.' using errcode = '23514';
  end if;
  insert into public.transactions (user_id, type, category_id, amount, currency, occurred_on, notes, payment_method, subscription_id)
  values (entry.user_id, entry.type, entry.category_id, entry.amount, entry.currency, paid_on, entry.name, entry.payment_method, entry.id);
  if entry.billing_period = 'weekly' then
    next_on := expected + 7;
  else
    month := (date_trunc('month', expected::timestamp) + case entry.billing_period when 'monthly' then interval '1 month' else interval '1 year' end)::date;
    next_on := month + least(coalesce(entry.billing_day, extract(day from expected)::integer), extract(day from (month + interval '1 month' - interval '1 day'))::integer) - 1;
  end if;
  update public.subscriptions s set next_due_on = next_on where s.id = entry.id;
  return next_on;
end $$;
revoke execute on function public.record_recurring(uuid, date, date) from public, anon;
grant execute on function public.record_recurring(uuid, date, date) to authenticated;

-- The names of one's own files, so the app can delete them before the account.
create function public.my_files() returns table (path text)
language sql stable set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'attachments' and (storage.foldername(o.name))[1] = (select auth.uid())::text order by o.name
$$;
revoke execute on function public.my_files() from public, anon;
grant execute on function public.my_files() to authenticated;

-- The only function that runs with more rights than the caller, because accounts belong to the sign-in service.
-- It can remove nothing but the caller's own account, and only within 10 minutes of typing the password.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  signed_in numeric;
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select max((step ->> 'timestamp')::numeric) into signed_in
  from jsonb_array_elements(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr', '[]')) as step
  where step ->> 'method' = 'password';
  if signed_in is null or signed_in < extract(epoch from now()) - 600 then
    raise exception 'Enter your password again to delete the account.' using errcode = '23514';
  end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'attachments' and (storage.foldername(o.name))[1] = me::text) then
    raise exception 'Your files have to be deleted first. Try again.' using errcode = '23514';
  end if;
  delete from auth.users u where u.id = me;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Finds entries of every module by their words. The caller's own rules apply to each table, so it can only find one's own.
create function public.search_everything(words text)
returns table (kind text, id uuid, parent uuid, title text, detail text, day date)
language sql stable set search_path = '' as $$
  with asked as (select '%' || regexp_replace(trim(left(words, 100)), '([\\%_])', '\\\1', 'g') || '%' as pattern where length(trim(words)) >= 2)
  (select 'task', t.id, null::uuid, t.title::text, t.status::text, t.due_on from public.tasks t, asked where concat_ws(' ', t.title, t.notes, t.category) ilike pattern order by t.updated_at desc limit 8)
  union all
  (select 'project', p.id, null, p.name::text, p.status::text, p.due_on from public.projects p, asked where concat_ws(' ', p.name, p.description) ilike pattern order by p.updated_at desc limit 8)
  union all
  (select 'subject', s.id, null, s.name::text, s.code::text, null from public.subjects s, asked where concat_ws(' ', s.name, s.code, s.description) ilike pattern order by s.name limit 8)
  union all
  (select 'chapter', c.id, c.subject_id, c.title::text, s.name::text, null from public.chapters c join public.subjects s on s.user_id = c.user_id and s.id = c.subject_id, asked where concat_ws(' ', c.title, c.notes) ilike pattern order by c.updated_at desc limit 8)
  union all
  (select 'exam', e.id, null, e.title::text, null, (e.exam_at at time zone 'UTC')::date from public.exams e, asked where concat_ws(' ', e.title, e.notes) ilike pattern order by e.exam_at desc limit 8)
  union all
  (select 'assignment', a.id, null, a.title::text, a.status::text, (a.due_at at time zone 'UTC')::date from public.assignments a, asked where concat_ws(' ', a.title, a.notes) ilike pattern order by a.updated_at desc limit 8)
  union all
  (select 'transaction', t.id, null, coalesce(nullif(t.notes::text, ''), c.name::text, 'No category'), t.type || ' ' || t.amount || ' ' || t.currency, t.occurred_on
    from public.transactions t left join public.money_categories c on c.user_id = t.user_id and c.id = t.category_id, asked where concat_ws(' ', t.notes, c.name) ilike pattern order by t.occurred_on desc limit 8)
  union all
  (select 'recurring', s.id, null, s.name::text, s.amount || ' ' || s.currency, s.next_due_on from public.subscriptions s, asked where concat_ws(' ', s.name, s.notes) ilike pattern order by s.name limit 8)
  union all
  (select 'savings', g.id, null, g.name::text, null, g.target_on from public.savings_goals g, asked where g.name ilike pattern order by g.name limit 8)
  union all
  (select 'debt', d.id, null, d.person::text, d.amount || ' ' || d.currency, d.due_on from public.debts d, asked where concat_ws(' ', d.person, d.notes) ilike pattern order by d.updated_at desc limit 8)
  union all
  (select 'student', s.id, null, s.name::text, s.subject::text, null from public.students s, asked where concat_ws(' ', s.name, s.subject, s.guardian_name) ilike pattern order by s.name limit 8)
  union all
  (select 'workout', w.id, null, w.name::text, null, w.performed_on from public.workouts w, asked where concat_ws(' ', w.name, w.notes) ilike pattern order by w.performed_on desc limit 8)
  union all
  (select 'workout_plan', p.id, null, p.name::text, null, null from public.workout_plans p, asked where concat_ws(' ', p.name, p.notes) ilike pattern order by p.name limit 8)
  union all
  (select 'exercise', e.id, null, e.name::text, e.muscle_group::text, null from public.exercises e, asked where e.name ilike pattern order by e.name limit 8)
  union all
  (select 'food', f.id, null, f.name::text, f.category::text, null from public.foods f, asked where f.name ilike pattern order by f.name limit 8)
  union all
  (select 'meal', m.id, null, m.name::text, m.meal_type::text, m.eaten_on from public.meals m, asked where concat_ws(' ', m.name, m.notes) ilike pattern and m.name is not null order by m.eaten_on desc limit 8)
  union all
  (select 'meal_plan', p.id, null, p.name::text, null, null from public.meal_plans p, asked where concat_ws(' ', p.name, p.notes) ilike pattern order by p.name limit 8)
  union all
  (select 'tracker', t.id, null, t.name::text, null, null from public.trackers t, asked where concat_ws(' ', t.name, t.description) ilike pattern order by t.name limit 8)
  union all
  (select 'record', r.id, r.tracker_id, t.name::text, left(found.text, 120), r.recorded_on from public.tracker_records r join public.trackers t on t.user_id = r.user_id and t.id = r.tracker_id, asked,
    lateral (select v.value as text from jsonb_each_text(r.data) v where v.value ilike pattern limit 1) found order by r.recorded_on desc limit 8)
$$;
revoke execute on function public.search_everything(text) from public, anon;
grant execute on function public.search_everything(text) to authenticated;
