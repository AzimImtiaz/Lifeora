-- Study: course details, topics, timed and recurring plans, the timer, exam preparation, and reports.

alter table public.subjects
  add column code public.short_text,
  add column description public.long_text not null default '',
  add column semester public.short_text,
  add column target_grade public.short_text;

alter table public.chapters
  add column notes public.long_text not null default '',
  add unique (user_id, id, subject_id);

create table public.study_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chapter_id uuid not null,
  title public.short_text not null,
  position integer not null default 0,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'done')),
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, chapter_id) references public.chapters (user_id, id) on delete cascade
);
create index on public.study_topics (user_id, chapter_id, position);

alter table public.exams
  add column location public.short_text,
  add column result public.short_text,
  add unique (user_id, id);

-- The chapters an exam covers. Without any, it covers the whole subject.
create table public.exam_chapters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exam_id uuid not null,
  chapter_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, exam_id, chapter_id),
  foreign key (user_id, exam_id) references public.exams (user_id, id) on delete cascade,
  foreign key (user_id, chapter_id) references public.chapters (user_id, id) on delete cascade
);
create index on public.exam_chapters (user_id, chapter_id);

-- Until now an entry could name a chapter of another subject. The chapter is the more exact choice, so its subject wins.
update public.study_plans p set subject_id = c.subject_id
  from public.chapters c where c.user_id = p.user_id and c.id = p.chapter_id and p.subject_id <> c.subject_id;
update public.study_sessions s set subject_id = c.subject_id
  from public.chapters c where c.user_id = s.user_id and c.id = s.chapter_id and s.subject_id <> c.subject_id;

-- Plans made before this migration have a length but no time of day, and stay valid.
alter table public.study_plans
  add column title public.short_text,
  add column starts_at time,
  add column ends_at time,
  add column priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  -- Plans created together as a repeating schedule share this value.
  add column series_id uuid,
  -- Set when the plan is revision for an exam.
  add column exam_id uuid,
  add unique (user_id, id),
  add constraint study_plans_time check (
    (starts_at is null and ends_at is null)
    or (starts_at is not null and ends_at is not null and ends_at > starts_at and minutes = extract(epoch from ends_at - starts_at) / 60)
  ),
  -- The chapter must belong to the subject.
  add foreign key (user_id, chapter_id, subject_id) references public.chapters (user_id, id, subject_id) on delete set null (chapter_id),
  add foreign key (user_id, exam_id) references public.exams (user_id, id) on delete set null (exam_id);
drop index public.study_plans_user_id_chapter_id_idx;
create index on public.study_plans (user_id, chapter_id, subject_id);
create index on public.study_plans (user_id, exam_id);
create index on public.study_plans (user_id, series_id, planned_on) where series_id is not null;

-- minutes is focused time; breaks are counted apart and never included.
alter table public.study_sessions
  add column plan_id uuid,
  add column started_at timestamptz,
  add column break_minutes integer not null default 0 check (break_minutes between 0 and 1440),
  add unique (user_id, id),
  add foreign key (user_id, chapter_id, subject_id) references public.chapters (user_id, id, subject_id) on delete set null (chapter_id),
  add foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete set null (plan_id);
drop index public.study_sessions_user_id_chapter_id_idx;
create index on public.study_sessions (user_id, chapter_id, subject_id);
create index on public.study_sessions (user_id, plan_id);

create table public.study_session_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid not null,
  topic_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, session_id, topic_id),
  foreign key (user_id, session_id) references public.study_sessions (user_id, id) on delete cascade,
  foreign key (user_id, topic_id) references public.study_topics (user_id, id) on delete cascade
);
create index on public.study_session_topics (user_id, topic_id);

-- The one timer a user can have running. It is kept here so a reload or another device can continue it.
create table public.study_timers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid,
  chapter_id uuid,
  plan_id uuid,
  mode text not null check (mode in ('stopwatch', 'pomodoro')),
  phase text not null default 'focus' check (phase in ('focus', 'break')),
  started_at timestamptz not null,
  -- Empty while paused.
  running_since timestamptz,
  -- Time in the current phase before running_since, then totals of the finished phases.
  phase_seconds integer not null default 0 check (phase_seconds >= 0),
  focus_seconds integer not null default 0 check (focus_seconds >= 0),
  break_seconds integer not null default 0 check (break_seconds >= 0),
  focus_minutes smallint not null default 25 check (focus_minutes between 1 and 180),
  break_minutes smallint not null default 5 check (break_minutes between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, subject_id) references public.subjects (user_id, id) on delete set null (subject_id),
  foreign key (user_id, chapter_id) references public.chapters (user_id, id) on delete set null (chapter_id),
  foreign key (user_id, chapter_id, subject_id) references public.chapters (user_id, id, subject_id) on delete set null (chapter_id),
  foreign key (user_id, plan_id) references public.study_plans (user_id, id) on delete set null (plan_id)
);
create index on public.study_timers (user_id, subject_id);
create index on public.study_timers (user_id, chapter_id, subject_id);
create index on public.study_timers (user_id, plan_id);

select private.protect_table(t) from unnest(array[
  'public.study_topics', 'public.exam_chapters', 'public.study_session_topics', 'public.study_timers'
]::regclass[]) as t;

-- A chapter with topics takes its progress and status from them; without topics it counts as one unit.
create view public.chapter_progress with (security_invoker = true) as
  select c.user_id, c.id, c.subject_id, c.title, c.position, c.notes, c.created_at,
    count(t.id) as topics,
    greatest(count(t.id), 1) as units,
    case when count(t.id) = 0 then (c.status = 'done')::integer else count(t.id) filter (where t.status = 'done') end as units_done,
    case
      when count(t.id) = 0 then c.status
      when bool_and(t.status = 'done') then 'done'
      when bool_or(t.status <> 'not_started') then 'in_progress'
      else 'not_started'
    end as status
  from public.chapters c
  left join public.study_topics t on t.user_id = c.user_id and t.chapter_id = c.id
  group by c.user_id, c.id;

create view public.exam_status with (security_invoker = true) as
  select e.user_id, e.id, e.subject_id, e.title, e.exam_at, e.location, e.result, e.notes,
    array(select x.chapter_id from public.exam_chapters x where x.user_id = e.user_id and x.exam_id = e.id order by x.chapter_id) as chapter_ids,
    coalesce(p.units, 0) as units, coalesce(p.units_done, 0) as units_done,
    coalesce(r.revisions, 0) as revisions, coalesce(r.revisions_done, 0) as revisions_done
  from public.exams e
  left join lateral (
    select sum(c.units) as units, sum(c.units_done) as units_done
    from public.chapter_progress c
    where c.user_id = e.user_id and case
      when exists (select 1 from public.exam_chapters x where x.user_id = e.user_id and x.exam_id = e.id)
        then exists (select 1 from public.exam_chapters x where x.user_id = e.user_id and x.exam_id = e.id and x.chapter_id = c.id)
      else c.subject_id = e.subject_id end
  ) p on true
  left join lateral (
    select count(*) as revisions, count(*) filter (where s.done) as revisions_done
    from public.study_plans s where s.user_id = e.user_id and s.exam_id = e.id
  ) r on true;

create view public.study_history with (security_invoker = true) as
  select s.user_id, s.id, s.subject_id, s.chapter_id, s.plan_id, s.studied_on, s.started_at, s.minutes, s.break_minutes, s.notes, s.created_at,
    j.name as subject_name, c.title as chapter_title,
    array(select x.topic_id from public.study_session_topics x where x.user_id = s.user_id and x.session_id = s.id order by x.topic_id) as topic_ids,
    concat_ws(' ', j.name, j.code, c.title, s.notes) as search_text
  from public.study_sessions s
  left join public.subjects j on j.user_id = s.user_id and j.id = s.subject_id
  left join public.chapters c on c.user_id = s.user_id and c.id = s.chapter_id;

revoke all on public.chapter_progress, public.exam_status, public.study_history from public, anon, authenticated;
grant select on public.chapter_progress, public.exam_status, public.study_history to authenticated, service_role;

-- Saves a session together with what it completed, so nothing is half saved. It runs with the
-- caller's own rights, so row-level security and the references above still apply.
create function public.save_study_session(session jsonb, topics uuid[], from_timer boolean) returns uuid
language plpgsql set search_path = '' as $$
declare
  given public.study_sessions := jsonb_populate_record(null::public.study_sessions, session);
  saved uuid;
begin
  -- Taking the timer away first means two devices cannot both save it.
  if from_timer then
    delete from public.study_timers where user_id = (select auth.uid());
    if not found then
      raise exception 'This timer was already saved or discarded.' using errcode = '23514';
    end if;
  end if;
  if given.id is null then
    insert into public.study_sessions (subject_id, chapter_id, plan_id, studied_on, started_at, minutes, break_minutes, notes)
    values (given.subject_id, given.chapter_id, given.plan_id, given.studied_on, given.started_at, given.minutes, coalesce(given.break_minutes, 0), coalesce(given.notes, ''))
    returning id into saved;
    update public.study_plans set done = true where user_id = (select auth.uid()) and id = given.plan_id and not done;
  else
    update public.study_sessions s
    set subject_id = given.subject_id, chapter_id = given.chapter_id, studied_on = given.studied_on,
      minutes = given.minutes, break_minutes = coalesce(given.break_minutes, 0), notes = coalesce(given.notes, '')
    where s.user_id = (select auth.uid()) and s.id = given.id
    returning s.id into saved;
    if saved is null then
      raise exception 'This session no longer exists.' using errcode = '23514';
    end if;
    delete from public.study_session_topics x where x.user_id = (select auth.uid()) and x.session_id = saved;
  end if;
  insert into public.study_session_topics (session_id, topic_id) select distinct saved, t from unnest(topics) as t;
  update public.study_topics t set status = 'done' where t.user_id = (select auth.uid()) and t.id = any (topics) and t.status <> 'done';
  return saved;
end $$;

create function public.save_exam(exam jsonb, chapters uuid[]) returns uuid
language plpgsql set search_path = '' as $$
declare
  given public.exams := jsonb_populate_record(null::public.exams, exam);
  saved uuid;
begin
  if given.id is null then
    insert into public.exams (subject_id, title, exam_at, location, result, notes)
    values (given.subject_id, given.title, given.exam_at, given.location, given.result, coalesce(given.notes, ''))
    returning id into saved;
  else
    update public.exams e
    set subject_id = given.subject_id, title = given.title, exam_at = given.exam_at,
      location = given.location, result = given.result, notes = coalesce(given.notes, '')
    where e.user_id = (select auth.uid()) and e.id = given.id
    returning e.id into saved;
    if saved is null then
      raise exception 'This exam no longer exists.' using errcode = '23514';
    end if;
    delete from public.exam_chapters x where x.user_id = (select auth.uid()) and x.exam_id = saved;
  end if;
  insert into public.exam_chapters (exam_id, chapter_id) select distinct saved, c from unnest(chapters) as c;
  return saved;
end $$;

-- Studied and planned minutes for each day and subject.
create function public.study_totals(from_day date, to_day date)
returns table (day date, subject_id uuid, subject_name text, studied bigint, planned bigint)
language sql stable set search_path = '' as $$
  select e.day, e.subject_id, j.name::text, sum(e.studied), sum(e.planned)
  from (
    select s.studied_on as day, s.subject_id, s.minutes as studied, 0 as planned
    from public.study_sessions s where s.user_id = (select auth.uid()) and s.studied_on between from_day and to_day
    union all
    select p.planned_on, p.subject_id, 0, p.minutes
    from public.study_plans p where p.user_id = (select auth.uid()) and p.planned_on between from_day and to_day
  ) e
  left join public.subjects j on j.user_id = (select auth.uid()) and j.id = e.subject_id
  group by e.day, e.subject_id, j.name
  order by e.day, j.name
$$;

revoke execute on function public.save_study_session(jsonb, uuid[], boolean), public.save_exam(jsonb, uuid[]), public.study_totals(date, date) from public, anon;
grant execute on function public.save_study_session(jsonb, uuid[], boolean), public.save_exam(jsonb, uuid[]), public.study_totals(date, date) to authenticated;
