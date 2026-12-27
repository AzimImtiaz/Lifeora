-- Adds the entries of a backup in one step: either all of them are saved or none.
-- It only ever inserts. An entry that already exists makes the whole call fail, so nothing can be overwritten.
-- Runs with the user's own rights, so row-level security and every check apply as usual.
create function public.restore_backup(owner uuid, entries jsonb, settings jsonb default null, dry_run boolean default true) returns integer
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
    'tracker_categories', 'trackers', 'tracker_fields', 'tracker_records', 'goals', 'goal_progress', 'dashboard_widgets'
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
        (display_name, currency, timezone, week_starts_on, remind_days_before, remind_overdue, water_sizes_ml, appearance, saved_themes) =
        (select s.display_name, s.currency, s.timezone, s.week_starts_on, s.remind_days_before, s.remind_overdue, s.water_sizes_ml, s.appearance, s.saved_themes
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
revoke execute on function public.restore_backup(uuid, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.restore_backup(uuid, jsonb, jsonb, boolean) to authenticated;
