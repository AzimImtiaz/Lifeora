-- Gym, body measurements and food.

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  muscle_group public.short_text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  weekdays public.weekday_list not null default '{}',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.workout_plan_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null,
  exercise_id uuid not null,
  position integer not null default 0,
  sets smallint check (sets between 1 and 100),
  reps smallint check (reps between 1 and 1000),
  weight_kg numeric(6, 2) check (weight_kg >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, plan_id) references public.workout_plans (user_id, id) on delete cascade,
  foreign key (user_id, exercise_id) references public.exercises (user_id, id) on delete cascade
);
create index on public.workout_plan_exercises (user_id, plan_id, position);
create index on public.workout_plan_exercises (user_id, exercise_id);

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid,
  name public.short_text not null,
  performed_on date not null,
  completed boolean not null default true,
  minutes integer check (minutes between 1 and 1440),
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, plan_id) references public.workout_plans (user_id, id) on delete set null (plan_id)
);
create index on public.workouts (user_id, performed_on);
create index on public.workouts (user_id, plan_id);

-- An exercise with history cannot be deleted, only archived.
create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id uuid not null,
  exercise_id uuid not null,
  position integer not null default 0,
  reps smallint check (reps between 0 and 1000),
  weight_kg numeric(6, 2) check (weight_kg >= 0),
  seconds integer check (seconds > 0),
  distance_m numeric(9, 2) check (distance_m > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(reps, seconds, distance_m) > 0),
  foreign key (user_id, workout_id) references public.workouts (user_id, id) on delete cascade,
  foreign key (user_id, exercise_id) references public.exercises (user_id, id)
);
create index on public.workout_sets (user_id, workout_id, position);
create index on public.workout_sets (user_id, exercise_id);

create table public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5, 2) check (weight_kg > 0),
  body_fat_percent numeric(4, 1) check (body_fat_percent between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, measured_on),
  check (num_nonnulls(weight_kg, body_fat_percent) > 0)
);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  eaten_on date not null,
  calories integer not null default 0 check (calories between 0 and 50000),
  protein_g numeric(6, 1) not null default 0 check (protein_g >= 0),
  water_l numeric(5, 2) not null default 0 check (water_l >= 0),
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.meals (user_id, eaten_on);

select private.protect_table(t) from unnest(array[
  'public.exercises', 'public.workout_plans', 'public.workout_plan_exercises', 'public.workouts',
  'public.workout_sets', 'public.body_measurements', 'public.meals'
]::regclass[]) as t;
