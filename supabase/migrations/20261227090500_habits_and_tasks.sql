-- Habits, routines, daily check-ins, projects and tasks.

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  routine_id uuid,
  name public.short_text not null,
  frequency text not null default 'daily' check (frequency in ('daily', 'weekly')),
  times_per_period smallint not null default 1 check (times_per_period between 1 and 100),
  weekdays public.weekday_list not null default '{0,1,2,3,4,5,6}',
  position integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, routine_id) references public.routines (user_id, id) on delete set null (routine_id)
);
create index on public.habits (user_id, routine_id);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  habit_id uuid not null,
  done_on date not null,
  times smallint not null default 1 check (times between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, habit_id, done_on),
  foreign key (user_id, habit_id) references public.habits (user_id, id) on delete cascade
);
create index on public.habit_logs (user_id, done_on);

create table public.daily_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  sleep_hours numeric(4, 2) check (sleep_hours between 0 and 24),
  reflection public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  description public.long_text not null default '',
  status text not null default 'active' check (status in ('active', 'paused', 'done', 'archived')),
  due_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid,
  title public.short_text not null,
  notes public.long_text not null default '',
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  due_on date,
  completed_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (completed_on is null or status = 'done'),
  foreign key (user_id, project_id) references public.projects (user_id, id) on delete set null (project_id)
);
create index on public.tasks (user_id, status, due_on);
create index on public.tasks (user_id, project_id);

select private.protect_table(t) from unnest(array[
  'public.routines', 'public.habits', 'public.habit_logs',
  'public.daily_checkins', 'public.projects', 'public.tasks'
]::regclass[]) as t;
