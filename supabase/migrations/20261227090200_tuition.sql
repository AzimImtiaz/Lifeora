-- Tuition: students, schedules, attendance, dues and payments.

create table public.students (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  subject public.short_text,
  contact public.short_text,
  monthly_fee public.money_amount,
  currency public.currency_code not null default 'BDT',
  joined_on date,
  active boolean not null default true,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.class_schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  minutes integer not null check (minutes between 1 and 1440),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, student_id, weekday, starts_at),
  foreign key (user_id, student_id) references public.students (user_id, id) on delete cascade
);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id uuid not null,
  class_on date not null,
  starts_at time,
  status text not null check (status in ('present', 'absent', 'cancelled')),
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (user_id, student_id, class_on, starts_at),
  foreign key (user_id, student_id) references public.students (user_id, id) on delete cascade
);
create index on public.attendance (user_id, class_on);

create table public.tuition_dues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id uuid not null,
  month date not null check (extract(day from month) = 1),
  amount public.money_amount not null,
  due_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, student_id, month),
  foreign key (user_id, student_id) references public.students (user_id, id) on delete cascade
);

-- Amounts are in the student's currency.
create table public.tuition_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  student_id uuid not null,
  amount public.money_amount not null,
  paid_on date not null,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, student_id) references public.students (user_id, id) on delete cascade
);
create index on public.tuition_payments (user_id, student_id);
create index on public.tuition_payments (user_id, paid_on);

select private.protect_table(t) from unnest(array[
  'public.students', 'public.class_schedules', 'public.attendance',
  'public.tuition_dues', 'public.tuition_payments'
]::regclass[]) as t;
