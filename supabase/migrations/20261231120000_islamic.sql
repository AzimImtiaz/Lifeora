-- Islamic: the five prayers, extra prayers, tasbih, daily amal, Quran reading and fasting.

create table public.prayers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prayed_on date not null,
  prayer text not null check (prayer in ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'witr', 'tahajjud', 'ishraq', 'duha', 'awwabin', 'tarawih', 'nafl')),
  -- 'qaza' was prayed after its time. A prayer without a row was not marked.
  how text not null check (how in ('jamaat', 'alone', 'qaza')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, prayed_on, prayer)
);

create table public.tasbih_counts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  counted_on date not null,
  dhikr public.short_text not null,
  amount integer not null check (amount between 1 and 1000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, counted_on, dhikr)
);

create table public.amal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.amal_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  amal_id uuid not null,
  done_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, amal_id, done_on),
  foreign key (user_id, amal_id) references public.amal (user_id, id) on delete cascade
);
create index on public.amal_logs (user_id, done_on);

create table public.quran_readings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  read_on date not null,
  pages numeric(5, 1) not null check (pages > 0 and pages <= 1000),
  -- Where the reading stopped.
  surah smallint check (surah between 1 and 114),
  ayah smallint check (ayah between 1 and 286),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ayah is null or surah is not null)
);
create index on public.quran_readings (user_id, read_on);

create table public.fasts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fasted_on date not null,
  kind text not null check (kind in ('ramadan', 'qaza', 'nafl')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, fasted_on)
);

select private.protect_table(target) from unnest(array[
  'public.prayers', 'public.tasbih_counts', 'public.amal', 'public.amal_logs', 'public.quran_readings', 'public.fasts'
]::regclass[]) as target;

-- The two functions below are the same as before, with the new tables in their lists. Their permissions stay as they are.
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
    'prayers', 'tasbih_counts', 'amal', 'amal_logs', 'quran_readings', 'fasts'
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
    'prayers', 'tasbih_counts', 'amal', 'amal_logs', 'quran_readings', 'fasts'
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
