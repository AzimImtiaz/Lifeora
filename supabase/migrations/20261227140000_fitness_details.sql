-- Fitness: exercise types, rest times, plan notes, body measurements, progress photos, and goals tied to an exercise.

alter table public.exercises
  -- Decides what is recorded for each set: weight and reps, reps, seconds, or distance and time.
  add column kind text not null default 'weight' check (kind in ('weight', 'reps', 'time', 'distance')),
  add column notes public.long_text not null default '';

alter table public.workout_plans add column notes public.long_text not null default '';

alter table public.workout_plan_exercises
  add column seconds integer check (seconds between 1 and 86400),
  add column distance_m numeric(9, 2) check (distance_m > 0),
  add column rest_seconds smallint check (rest_seconds between 0 and 3600);

alter table public.workout_sets add column rest_seconds smallint check (rest_seconds between 0 and 3600);

alter table public.body_measurements
  add column height_cm numeric(5, 1) check (height_cm between 30 and 300),
  add column neck_cm numeric(5, 1) check (neck_cm between 1 and 500),
  add column shoulders_cm numeric(5, 1) check (shoulders_cm between 1 and 500),
  add column chest_cm numeric(5, 1) check (chest_cm between 1 and 500),
  add column arms_cm numeric(5, 1) check (arms_cm between 1 and 500),
  add column waist_cm numeric(5, 1) check (waist_cm between 1 and 500),
  add column hips_cm numeric(5, 1) check (hips_cm between 1 and 500),
  add column thighs_cm numeric(5, 1) check (thighs_cm between 1 and 500),
  add column calves_cm numeric(5, 1) check (calves_cm between 1 and 500),
  add column notes public.long_text not null default '',
  drop constraint body_measurements_check,
  add constraint body_measurements_not_empty check (
    num_nonnulls(weight_kg, body_fat_percent, height_cm, neck_cm, shoulders_cm, chest_cm, arms_cm, waist_cm, hips_cm, thighs_cm, calves_cm) > 0
  );

-- Describes a picture in the private bucket 'attachments'. Its path starts with the owner's id.
create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  taken_on date not null,
  pose text not null default 'front' check (pose in ('front', 'side', 'back', 'other')),
  notes public.long_text not null default '',
  path text not null unique check (char_length(path) <= 300 and starts_with(path, user_id::text || '/')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.progress_photos (user_id, taken_on);
select private.protect_table('public.progress_photos');

alter table public.goals
  add column exercise_id uuid,
  -- Where the user started, so progress towards a lower weight can be measured too.
  add column start_value numeric check (start_value >= 0),
  add foreign key (user_id, exercise_id) references public.exercises (user_id, id) on delete cascade;
create index on public.goals (user_id, exercise_id);

-- One row for each exercise in a completed workout, for records, progress and reports.
create view public.exercise_history with (security_invoker = true) as
  select s.user_id, s.workout_id, s.exercise_id, w.performed_on,
    count(*) as sets,
    coalesce(sum(s.reps), 0) as reps,
    max(s.weight_kg) filter (where s.reps > 0) as top_weight_kg,
    (array_agg(s.reps order by s.weight_kg desc nulls last, s.reps desc) filter (where s.reps > 0))[1] as top_weight_reps,
    max(s.reps) as top_reps,
    coalesce(sum(s.reps * s.weight_kg), 0) as volume_kg,
    coalesce(sum(s.seconds), 0) as seconds,
    max(s.seconds) as top_seconds,
    coalesce(sum(s.distance_m), 0) as distance_m,
    max(s.distance_m) as top_distance_m
  from public.workout_sets s
  join public.workouts w on w.user_id = s.user_id and w.id = s.workout_id
  where w.completed
  group by s.user_id, s.workout_id, s.exercise_id, w.performed_on;
revoke all on public.exercise_history from public, anon, authenticated;
grant select on public.exercise_history to authenticated, service_role;

-- Saves a workout together with its sets, so a failure never leaves half of it.
create function public.save_workout(workout jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  given public.workouts := jsonb_populate_record(null::public.workouts, workout);
  saved uuid;
begin
  if given.id is null then
    insert into public.workouts (plan_id, name, performed_on, minutes, notes)
    values (given.plan_id, given.name, given.performed_on, given.minutes, coalesce(given.notes, ''))
    returning id into saved;
  else
    update public.workouts w
    set name = given.name, performed_on = given.performed_on, minutes = given.minutes, notes = coalesce(given.notes, '')
    where w.user_id = (select auth.uid()) and w.id = given.id
    returning w.id into saved;
    if saved is null then
      raise exception 'This workout no longer exists.' using errcode = '23514';
    end if;
    delete from public.workout_sets s where s.user_id = (select auth.uid()) and s.workout_id = saved;
  end if;
  insert into public.workout_sets (workout_id, exercise_id, position, reps, weight_kg, seconds, distance_m, rest_seconds)
  select saved, s.exercise_id, e.n - 1, s.reps, s.weight_kg, s.seconds, s.distance_m, s.rest_seconds
  from jsonb_array_elements(workout -> 'sets') with ordinality as e (item, n)
  cross join lateral jsonb_populate_record(null::public.workout_sets, e.item) as s;
  return saved;
end $$;

-- Saves a plan together with its exercises.
create function public.save_workout_plan(plan jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  given public.workout_plans := jsonb_populate_record(null::public.workout_plans, plan);
  saved uuid;
begin
  if given.id is null then
    insert into public.workout_plans (name, weekdays, notes)
    values (given.name, coalesce(given.weekdays, '{}'), coalesce(given.notes, ''))
    returning id into saved;
  else
    update public.workout_plans p
    set name = given.name, weekdays = coalesce(given.weekdays, '{}'), notes = coalesce(given.notes, '')
    where p.user_id = (select auth.uid()) and p.id = given.id
    returning p.id into saved;
    if saved is null then
      raise exception 'This plan no longer exists.' using errcode = '23514';
    end if;
    delete from public.workout_plan_exercises x where x.user_id = (select auth.uid()) and x.plan_id = saved;
  end if;
  insert into public.workout_plan_exercises (plan_id, exercise_id, position, sets, reps, weight_kg, seconds, distance_m, rest_seconds)
  select saved, x.exercise_id, e.n - 1, x.sets, x.reps, x.weight_kg, x.seconds, x.distance_m, x.rest_seconds
  from jsonb_array_elements(plan -> 'exercises') with ordinality as e (item, n)
  cross join lateral jsonb_populate_record(null::public.workout_plan_exercises, e.item) as x;
  return saved;
end $$;

revoke execute on function public.save_workout(jsonb), public.save_workout_plan(jsonb) from public, anon;
grant execute on function public.save_workout(jsonb), public.save_workout_plan(jsonb) to authenticated;
