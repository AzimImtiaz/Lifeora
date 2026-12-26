-- Study planner and research log.
-- References include user_id, so a row can never point at another user's data.

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid not null,
  title public.short_text not null,
  position integer not null default 0,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, subject_id) references public.subjects (user_id, id) on delete cascade
);
create index on public.chapters (user_id, subject_id, position);

create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid,
  chapter_id uuid,
  planned_on date not null,
  minutes integer not null check (minutes between 1 and 1440),
  done boolean not null default false,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, subject_id) references public.subjects (user_id, id) on delete set null (subject_id),
  foreign key (user_id, chapter_id) references public.chapters (user_id, id) on delete set null (chapter_id)
);
create index on public.study_plans (user_id, planned_on);
create index on public.study_plans (user_id, subject_id);
create index on public.study_plans (user_id, chapter_id);

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid,
  chapter_id uuid,
  studied_on date not null,
  minutes integer not null check (minutes between 0 and 1440),
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, subject_id) references public.subjects (user_id, id) on delete set null (subject_id),
  foreign key (user_id, chapter_id) references public.chapters (user_id, id) on delete set null (chapter_id)
);
create index on public.study_sessions (user_id, studied_on);
create index on public.study_sessions (user_id, subject_id);
create index on public.study_sessions (user_id, chapter_id);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid,
  title public.short_text not null,
  exam_at timestamptz not null,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, subject_id) references public.subjects (user_id, id) on delete set null (subject_id)
);
create index on public.exams (user_id, exam_at);
create index on public.exams (user_id, subject_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid,
  title public.short_text not null,
  due_at timestamptz,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, subject_id) references public.subjects (user_id, id) on delete set null (subject_id)
);
create index on public.assignments (user_id, due_at);
create index on public.assignments (user_id, subject_id);

create table public.research_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title public.short_text not null,
  worked_on date not null,
  minutes integer not null default 0 check (minutes between 0 and 1440),
  papers integer not null default 0 check (papers >= 0),
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.research_sessions (user_id, worked_on);

select private.protect_table(t) from unnest(array[
  'public.subjects', 'public.chapters', 'public.study_plans', 'public.study_sessions',
  'public.exams', 'public.assignments', 'public.research_sessions'
]::regclass[]) as t;
