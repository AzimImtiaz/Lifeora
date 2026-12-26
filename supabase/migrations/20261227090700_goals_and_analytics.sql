-- Goals, dashboard layout, and read-only summaries.

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title public.short_text not null,
  module text not null check (module in ('study', 'research', 'money', 'fitness', 'food', 'tuition', 'habits', 'tasks', 'tracker', 'general')),
  -- What is measured, for example study_minutes. Empty means progress is entered by hand.
  metric public.short_text,
  tracker_id uuid,
  tracker_field_id uuid,
  target numeric not null check (target > 0),
  unit public.short_text,
  period text not null default 'once' check (period in ('once', 'daily', 'weekly', 'monthly', 'yearly')),
  starts_on date not null default current_date,
  ends_on date,
  status text not null default 'active' check (status in ('active', 'achieved', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  check (ends_on is null or ends_on >= starts_on),
  check ((module = 'tracker') = (tracker_id is not null)),
  check (tracker_field_id is null or tracker_id is not null),
  foreign key (user_id, tracker_id) references public.trackers (user_id, id) on delete cascade,
  foreign key (user_id, tracker_id, tracker_field_id) references public.tracker_fields (user_id, tracker_id, id) on delete cascade
);
create index on public.goals (user_id, status);
create index on public.goals (user_id, tracker_id, tracker_field_id);

create table public.goal_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  recorded_on date not null,
  amount numeric not null check (amount <> 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, goal_id) references public.goals (user_id, id) on delete cascade
);
create index on public.goal_progress (user_id, goal_id, recorded_on);

create table public.dashboard_widgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  widget public.short_text not null,
  position integer not null default 0,
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.dashboard_widgets (user_id, position);

select private.protect_table(t) from unnest(array[
  'public.goals', 'public.goal_progress', 'public.dashboard_widgets'
]::regclass[]) as t;

-- security_invoker makes each view obey the signed-in user's row-level security.
create view public.daily_metrics with (security_invoker = true) as
  select user_id, day, metric, sum(amount) as amount
  from (
    select user_id, studied_on as day, 'study_minutes' as metric, minutes::numeric as amount from public.study_sessions
    union all select user_id, worked_on, 'research_minutes', minutes from public.research_sessions
    union all select user_id, eaten_on, 'calories', calories from public.meals
    union all select user_id, eaten_on, 'protein_g', protein_g from public.meals
    union all select user_id, eaten_on, 'water_l', water_l from public.meals
    union all select user_id, performed_on, 'workouts', 1 from public.workouts where completed
    union all select user_id, done_on, 'habits_done', 1 from public.habit_logs
    union all select user_id, completed_on, 'tasks_done', 1 from public.tasks where completed_on is not null
  ) as entries
  group by user_id, day, metric;

create view public.monthly_money with (security_invoker = true) as
  select user_id, date_trunc('month', occurred_on)::date as month, currency,
    coalesce(sum(amount) filter (where type = 'income'), 0) as income,
    coalesce(sum(amount) filter (where type = 'expense'), 0) as expenses,
    coalesce(sum(case when type = 'income' then amount else -amount end), 0) as net
  from public.transactions
  group by user_id, date_trunc('month', occurred_on)::date, currency;

create view public.student_balances with (security_invoker = true) as
  select s.user_id, s.id as student_id, s.name, s.currency,
    coalesce(d.total, 0) as charged, coalesce(p.total, 0) as paid, coalesce(d.total, 0) - coalesce(p.total, 0) as outstanding
  from public.students s
  left join (select user_id, student_id, sum(amount) as total from public.tuition_dues group by user_id, student_id) d
    on d.user_id = s.user_id and d.student_id = s.id
  left join (select user_id, student_id, sum(amount) as total from public.tuition_payments group by user_id, student_id) p
    on p.user_id = s.user_id and p.student_id = s.id;

revoke all on public.daily_metrics, public.monthly_money, public.student_balances from public, anon, authenticated;
grant select on public.daily_metrics, public.monthly_money, public.student_balances to authenticated, service_role;
