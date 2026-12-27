-- Tasks: start dates, urgency, categories, tags, subtasks, private attachments, milestones and reminder settings.

alter table public.tasks
  drop constraint tasks_priority_check,
  -- 'normal' is shown as Medium.
  add constraint tasks_priority_check check (priority in ('low', 'normal', 'high', 'urgent')),
  add column start_on date,
  add column category public.short_text,
  add column tags text[] not null default '{}' check (
    cardinality(tags) <= 20 and array_position(tags, null) is null and '' <> all (tags) and char_length(array_to_string(tags, ',')) <= 1000
  ),
  add constraint tasks_dates check (start_on is null or due_on is null or start_on <= due_on),
  add unique (user_id, id);
create index on public.tasks (user_id, completed_on) where completed_on is not null;

create table public.subtasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id uuid not null,
  title public.short_text not null,
  done boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, task_id) references public.tasks (user_id, id) on delete cascade
);
create index on public.subtasks (user_id, task_id, position);

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null,
  title public.short_text not null,
  due_on date,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, project_id) references public.projects (user_id, id) on delete cascade
);
create index on public.project_milestones (user_id, project_id, due_on);

-- Describes a file in the private bucket below. Its path starts with the owner's id.
create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id uuid not null,
  name public.short_text not null,
  path text not null unique check (char_length(path) <= 300 and starts_with(path, user_id::text || '/')),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, task_id) references public.tasks (user_id, id) on delete cascade
);
create index on public.task_attachments (user_id, task_id);

select private.protect_table(t) from unnest(array[
  'public.subtasks', 'public.project_milestones', 'public.task_attachments'
]::regclass[]) as t;

alter table public.profiles
  -- How many days before the due date a task is mentioned.
  add column remind_days_before smallint not null default 1 check (remind_days_before between 0 and 30),
  add column remind_overdue boolean not null default true;

-- Files up to 10 MB, never public. Each user can reach only the folder named after their id.
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy "Users read their own attachments" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users add their own attachments" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users delete their own attachments" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
