-- Money: exact decimal amounts, each with a currency.

create table public.money_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  type text not null check (type in ('income', 'expense')),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, type, name)
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid,
  name public.short_text not null,
  amount public.money_amount not null,
  currency public.currency_code not null default 'BDT',
  billing_period text not null check (billing_period in ('weekly', 'monthly', 'yearly')),
  next_due_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, category_id) references public.money_categories (user_id, id) on delete set null (category_id)
);
create index on public.subscriptions (user_id, next_due_on);
create index on public.subscriptions (user_id, category_id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  category_id uuid,
  amount public.money_amount not null,
  currency public.currency_code not null default 'BDT',
  occurred_on date not null,
  notes public.long_text not null default '',
  subscription_id uuid,
  -- A tuition payment can become income once only, so it is never counted twice.
  tuition_payment_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, tuition_payment_id),
  check (tuition_payment_id is null or type = 'income'),
  check (subscription_id is null or type = 'expense'),
  foreign key (user_id, category_id) references public.money_categories (user_id, id) on delete set null (category_id),
  foreign key (user_id, subscription_id) references public.subscriptions (user_id, id) on delete set null (subscription_id),
  foreign key (user_id, tuition_payment_id) references public.tuition_payments (user_id, id) on delete cascade
);
create index on public.transactions (user_id, occurred_on);
create index on public.transactions (user_id, category_id);
create index on public.transactions (user_id, subscription_id);

-- A budget without a category covers all spending.
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid,
  period text not null check (period in ('daily', 'weekly', 'monthly', 'yearly')),
  amount public.money_amount not null,
  currency public.currency_code not null default 'BDT',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (user_id, category_id, period, currency),
  foreign key (user_id, category_id) references public.money_categories (user_id, id) on delete cascade
);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  target public.money_amount not null,
  currency public.currency_code not null default 'BDT',
  target_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

-- Negative amounts are withdrawals.
create table public.savings_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  savings_goal_id uuid not null,
  amount numeric(14, 2) not null check (amount <> 0),
  saved_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, savings_goal_id) references public.savings_goals (user_id, id) on delete cascade
);
create index on public.savings_entries (user_id, savings_goal_id, saved_on);

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  person public.short_text not null,
  direction text not null check (direction in ('i_owe', 'owed_to_me')),
  amount public.money_amount not null,
  currency public.currency_code not null default 'BDT',
  started_on date not null,
  due_on date,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  debt_id uuid not null,
  amount public.money_amount not null,
  paid_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, debt_id) references public.debts (user_id, id) on delete cascade
);
create index on public.debt_payments (user_id, debt_id, paid_on);

select private.protect_table(t) from unnest(array[
  'public.money_categories', 'public.subscriptions', 'public.transactions', 'public.budgets',
  'public.savings_goals', 'public.savings_entries', 'public.debts', 'public.debt_payments'
]::regclass[]) as t;
