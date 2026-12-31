-- Cash, bank and mobile banking apart from each other.

-- A count can say how much was in each place. Counts from before this hold only the total.
alter table public.money_counts
  add column cash numeric(14, 2) check (cash >= 0),
  add column bank numeric(14, 2) check (bank >= 0),
  add column mobile_banking numeric(14, 2) check (mobile_banking >= 0),
  add check (num_nonnulls(cash, bank, mobile_banking) in (0, 3) and (cash is null or cash + bank + mobile_banking = amount));

-- Where lent, borrowed or returned money came from or went to.
alter table public.debts add column payment_method text not null default 'cash' check (payment_method in ('cash', 'bank', 'mobile_banking'));
alter table public.debt_payments add column payment_method text not null default 'cash' check (payment_method in ('cash', 'bank', 'mobile_banking'));

-- Money moved from one place to another, such as cash taken to the bank. It is neither income nor an expense.
create table public.money_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  moved_on date not null,
  amount public.money_amount not null,
  currency public.currency_code not null default 'BDT',
  from_place text not null check (from_place in ('cash', 'bank', 'mobile_banking')),
  to_place text not null check (to_place in ('cash', 'bank', 'mobile_banking')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_place <> to_place)
);
create index on public.money_transfers (user_id, currency, moved_on);
select private.protect_table('public.money_transfers');

-- As before, with the place at the end. An entry without a payment method counts as cash.
create or replace view public.money_flow with (security_invoker = true) as
  select t.user_id, t.currency, t.occurred_on as moved_on, t.created_at, t.type as kind, case t.type when 'income' then t.amount else -t.amount end as amount, coalesce(t.payment_method, 'cash') as place
  from public.transactions t
  union all
  select d.user_id, d.currency, d.started_on, d.created_at, case d.direction when 'i_owe' then 'borrowed' else 'lent' end, case d.direction when 'i_owe' then d.amount else -d.amount end, d.payment_method
  from public.debts d
  union all
  select p.user_id, d.currency, p.paid_on, p.created_at, case d.direction when 'i_owe' then 'paid_back' else 'returned' end, case d.direction when 'i_owe' then -p.amount else p.amount end, p.payment_method
  from public.debt_payments p
  join public.debts d on d.user_id = p.user_id and d.id = p.debt_id;

create or replace view public.money_count_status with (security_invoker = true) as
  select c.user_id, c.id, c.currency, c.counted_on, c.created_at, c.amount, moved.before,
    c.amount - moved.before - lag(c.amount - moved.before) over (partition by c.user_id, c.currency order by c.counted_on, c.created_at, c.id) as difference,
    c.cash, c.bank, c.mobile_banking
  from public.money_counts c
  cross join lateral (
    select coalesce(sum(f.amount), 0) as before from public.money_flow f
    where f.user_id = c.user_id and f.currency = c.currency and (f.moved_on, f.created_at) <= (c.counted_on, c.created_at)
  ) moved;

-- How much there is in each place: the latest count and everything after it. Nothing when that count holds only a total.
create function public.money_places(to_day date)
returns table (place text, amount numeric)
language sql stable set search_path = '' as $$
  with latest as (
    select c.* from public.money_counts c join public.profiles p on p.user_id = c.user_id and p.currency = c.currency
    where c.user_id = (select auth.uid()) and c.counted_on <= to_day
    order by c.counted_on desc, c.created_at desc, c.id desc limit 1
  ), moved as (
    select f.user_id, f.currency, f.moved_on, f.created_at, f.place, f.amount from public.money_flow f
    union all
    select t.user_id, t.currency, t.moved_on, t.created_at, t.from_place, -t.amount from public.money_transfers t
    union all
    select t.user_id, t.currency, t.moved_on, t.created_at, t.to_place, t.amount from public.money_transfers t
  )
  select v.place, v.counted + coalesce((
    select sum(m.amount) from moved m
    where m.user_id = l.user_id and m.currency = l.currency and m.place = v.place and m.moved_on <= to_day and (m.moved_on, m.created_at) > (l.counted_on, l.created_at)
  ), 0)
  from latest l cross join lateral (values ('cash', l.cash), ('bank', l.bank), ('mobile_banking', l.mobile_banking)) as v (place, counted)
  where v.counted is not null
$$;
revoke all on function public.money_places(date) from public, anon;
grant execute on function public.money_places(date) to authenticated, service_role;

-- The two functions below are the same as before, with the new table in their lists. Their permissions stay as they are.
create or replace function public.restore_backup(owner uuid, entries jsonb, settings jsonb default null, dry_run boolean default true) returns integer
language plpgsql set search_path = '' set statement_timeout = '60s' as $$
declare
  -- Tables come after the ones they refer to.
  allowed constant text[] := array[
    'subjects', 'chapters', 'study_topics', 'exams', 'exam_chapters', 'study_plans', 'study_sessions', 'study_session_topics', 'assignments', 'research_sessions',
    'students', 'class_schedules', 'attendance', 'tuition_dues', 'tuition_payments',
    'money_categories', 'subscriptions', 'transactions', 'budgets', 'savings_goals', 'savings_entries', 'debts', 'debt_payments',
    'exercises', 'workout_plans', 'workout_plan_exercises', 'workouts', 'workout_sets', 'body_measurements', 'progress_photos',
    'foods', 'planned_meals', 'meal_plans', 'meal_plan_items', 'meals', 'water_logs',
    'routines', 'habits', 'habit_logs', 'daily_checkins', 'projects', 'project_milestones', 'tasks', 'subtasks', 'task_attachments',
    'tracker_categories', 'trackers', 'tracker_fields', 'tracker_records', 'goals', 'goal_progress', 'dashboard_widgets',
    'prayers', 'tasbih_counts', 'amal', 'amal_logs', 'quran_readings', 'fasts', 'prayer_amal', 'money_counts', 'money_transfers'
  ];
  target text;
  names text[];
  listed text;
  part integer;
  added integer := 0;
begin
  if owner is distinct from (select auth.uid()) then
    raise exception 'You are signed in with another account now. Start the restore again.' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_object_keys(entries) as key where key <> all (allowed)) then
    raise exception 'This backup holds something this version of LIFEORA does not know.' using errcode = '23514';
  end if;
  begin
    foreach target in array allowed loop
      continue when coalesce(jsonb_array_length(entries -> target), 0) = 0;
      select array_agg(distinct key) into names from jsonb_array_elements(entries -> target) as entry, jsonb_object_keys(entry) as key;
      if not 'id' = any (names) or exists (
        select 1 from unnest(names) as key where key = 'user_id' or not exists (
          select 1 from pg_catalog.pg_attribute a
          where a.attrelid = format('public.%I', target)::regclass and a.attname = key and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
        )
      ) then
        raise exception 'This backup holds something this version of LIFEORA does not know.' using errcode = '23514';
      end if;
      select string_agg(quote_ident(key), ', ') into listed from unnest(names) as key;
      execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)', target, listed, listed, target)
        using entries -> target;
      get diagnostics part = row_count;
      added := added + part;
    end loop;
    if settings is not null then
      update public.profiles p set
        (display_name, currency, timezone, week_starts_on, remind_days_before, remind_overdue, water_sizes_ml, appearance, saved_themes, avatar_path) =
        (select s.display_name, s.currency, s.timezone, s.week_starts_on, s.remind_days_before, s.remind_overdue, s.water_sizes_ml, s.appearance, s.saved_themes, s.avatar_path
          from jsonb_populate_record(p, settings) as s)
      where p.user_id = owner;
    end if;
    if dry_run then
      -- Leaves this block, which takes back everything done in it.
      raise exception 'dry run' using errcode = 'LFDRY';
    end if;
  exception when sqlstate 'LFDRY' then
    null;
  end;
  return added;
end $$;

create or replace function public.delete_my_data() returns integer
language plpgsql set search_path = '' set statement_timeout = '60s' as $$
declare
  me uuid := (select auth.uid());
  signed_in numeric;
  -- Tables come after the ones they refer to, and are emptied from the end.
  tables constant text[] := array[
    'subjects', 'chapters', 'study_topics', 'exams', 'exam_chapters', 'study_plans', 'study_sessions', 'study_session_topics', 'study_timers', 'assignments', 'research_sessions',
    'students', 'class_schedules', 'attendance', 'tuition_dues', 'tuition_payments',
    'money_categories', 'subscriptions', 'transactions', 'budgets', 'savings_goals', 'savings_entries', 'debts', 'debt_payments',
    'exercises', 'workout_plans', 'workout_plan_exercises', 'workouts', 'workout_sets', 'body_measurements', 'progress_photos',
    'foods', 'planned_meals', 'meal_plans', 'meal_plan_items', 'meals', 'water_logs',
    'routines', 'habits', 'habit_logs', 'daily_checkins', 'projects', 'project_milestones', 'tasks', 'subtasks', 'task_attachments',
    'tracker_categories', 'trackers', 'tracker_fields', 'tracker_records', 'goals', 'goal_progress', 'dashboard_widgets',
    'prayers', 'tasbih_counts', 'amal', 'amal_logs', 'quran_readings', 'fasts', 'prayer_amal', 'money_counts', 'money_transfers'
  ];
  part integer;
  removed integer := 0;
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select max((step ->> 'timestamp')::numeric) into signed_in
  from jsonb_array_elements(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr', '[]')) as step
  where step ->> 'method' = 'password';
  if signed_in is null or signed_in < extract(epoch from now()) - 600 then
    raise exception 'Enter your password again to delete your data.' using errcode = '23514';
  end if;
  for i in reverse array_length(tables, 1)..1 loop
    -- Income from tuition goes together with its payment.
    execute format('delete from public.%I where user_id = $1', tables[i]) || case when tables[i] = 'transactions' then ' and tuition_payment_id is null' else '' end using me;
    get diagnostics part = row_count;
    removed := removed + part;
  end loop;
  update public.profiles set remind_days_before = default, remind_overdue = default, water_sizes_ml = default, appearance = default, saved_themes = default, avatar_path = default
  where user_id = me;
  return removed;
end $$;
