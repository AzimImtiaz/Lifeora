-- Money: payment methods, matching categories, budget alerts, savings, search and reports.

alter table public.transactions
  add column payment_method text check (payment_method in ('cash', 'bank', 'mobile_banking'));
alter table public.tuition_payments
  add column payment_method text check (payment_method in ('cash', 'bank', 'mobile_banking'));

-- An expense can only use an expense category, and income only an income category.
alter table public.money_categories add unique (user_id, id, type);
create unique index on public.money_categories (user_id, type, lower(btrim(name)));
alter table public.transactions
  add foreign key (user_id, category_id, type) references public.money_categories (user_id, id, type) on delete set null (category_id);

-- Budgets limit spending, so their category must be an expense category.
alter table public.budgets
  add column alert_percent smallint not null default 80 check (alert_percent between 1 and 100),
  add column category_type text not null generated always as ('expense') stored,
  add foreign key (user_id, category_id, category_type) references public.money_categories (user_id, id, type) on delete cascade;
create index on public.transactions (user_id, category_id, type);
create index on public.budgets (user_id, category_id, category_type);

create or replace function private.sync_tuition_income() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.transactions (user_id, type, amount, currency, occurred_on, notes, payment_method, tuition_payment_id)
  select new.user_id, 'income', new.amount, s.currency, new.paid_on, 'Tuition: ' || s.name, new.payment_method, new.id
  from public.students s where s.user_id = new.user_id and s.id = new.student_id
  on conflict (user_id, tuition_payment_id) do update
    set amount = excluded.amount, currency = excluded.currency, occurred_on = excluded.occurred_on,
      notes = excluded.notes, payment_method = excluded.payment_method;
  return null;
end $$;

-- Tuition income mirrors its payment. A direct change would make the two disagree, so only
-- changes that come from the payment itself (inside another trigger) are let through.
create function private.keep_tuition_income() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'This income comes from Tuition. Change the payment there.' using errcode = '23514';
end $$;
create trigger keep_tuition_income before update or delete on public.transactions
  for each row when (old.tuition_payment_id is not null and pg_trigger_depth() = 0)
  execute function private.keep_tuition_income();

-- A goal can never hold less than nothing.
create function private.check_savings() returns trigger
language plpgsql set search_path = '' as $$
declare
  goal uuid := case when tg_op = 'DELETE' then old.savings_goal_id else new.savings_goal_id end;
begin
  -- Locks the goal, so two withdrawals at once cannot both pass. It is gone if the goal is being deleted.
  perform 1 from public.savings_goals g where g.id = goal for update;
  if found and (select coalesce(sum(e.amount), 0) from public.savings_entries e where e.savings_goal_id = goal) < 0 then
    raise exception 'This goal does not have that much saved.' using errcode = '23514';
  end if;
  return null;
end $$;
create trigger check_savings after insert or update or delete on public.savings_entries
  for each row execute function private.check_savings();

create view public.savings_status with (security_invoker = true) as
  select g.user_id, g.id, g.name, g.target, g.currency, g.target_on, coalesce(sum(e.amount), 0) as saved
  from public.savings_goals g
  left join public.savings_entries e on e.user_id = g.user_id and e.savings_goal_id = g.id
  group by g.user_id, g.id, g.name, g.target, g.currency, g.target_on;

-- Transactions with their category name and one text to search in.
create view public.money_history with (security_invoker = true) as
  select t.user_id, t.id, t.type, t.category_id, c.name as category_name, t.amount, t.currency, t.occurred_on,
    t.payment_method, t.notes, t.tuition_payment_id, t.created_at,
    concat_ws(' ', t.notes, c.name, t.amount::text) as search_text
  from public.transactions t
  left join public.money_categories c on c.user_id = t.user_id and c.id = t.category_id;

revoke all on public.savings_status, public.money_history from public, anon, authenticated;
grant select on public.savings_status, public.money_history to authenticated, service_role;

-- Totals between two days, for each day or month, type, category and payment method.
create function public.money_totals(from_day date, to_day date, by_month boolean)
returns table (bucket date, type text, currency text, category_id uuid, category_name text, payment_method text, total numeric, entries bigint)
language sql stable set search_path = '' as $$
  select case when by_month then date_trunc('month', t.occurred_on)::date else t.occurred_on end,
    t.type, t.currency::text, t.category_id, c.name::text, t.payment_method, sum(t.amount), count(*)
  from public.transactions t
  left join public.money_categories c on c.user_id = t.user_id and c.id = t.category_id
  where t.user_id = (select auth.uid()) and t.occurred_on between from_day and to_day
  group by 1, 2, 3, 4, 5, 6
  order by 1, 2, 3, 5, 6
$$;

-- What each budget has used in the day, week, month or year that contains on_day.
create function public.budget_status(on_day date)
returns table (id uuid, category_id uuid, category_name text, period text, amount numeric, currency text, alert_percent smallint, spent numeric)
language sql stable set search_path = '' as $$
  select b.id, b.category_id, c.name::text, b.period, b.amount::numeric, b.currency::text, b.alert_percent,
    coalesce((
      select sum(t.amount) from public.transactions t
      where t.user_id = b.user_id and t.type = 'expense' and t.currency = b.currency
        and (b.category_id is null or t.category_id = b.category_id)
        and t.occurred_on >= span.first_day and t.occurred_on < span.next_day
    ), 0)
  from public.budgets b
  join public.profiles p on p.user_id = b.user_id
  left join public.money_categories c on c.user_id = b.user_id and c.id = b.category_id
  cross join lateral (
    select on_day - ((extract(dow from on_day)::integer - p.week_starts_on + 7) % 7) as week_start
  ) w
  cross join lateral (
    select
      case b.period when 'daily' then on_day when 'weekly' then w.week_start
        when 'monthly' then date_trunc('month', on_day)::date else date_trunc('year', on_day)::date end as first_day,
      case b.period when 'daily' then on_day + 1 when 'weekly' then w.week_start + 7
        when 'monthly' then (date_trunc('month', on_day) + interval '1 month')::date
        else (date_trunc('year', on_day) + interval '1 year')::date end as next_day
  ) span
  where b.user_id = (select auth.uid())
  order by b.category_id is not null, c.name, b.period
$$;

revoke execute on function public.money_totals(date, date, boolean), public.budget_status(date) from public, anon;
grant execute on function public.money_totals(date, date, boolean), public.budget_status(date) to authenticated;
revoke execute on function private.keep_tuition_income(), private.check_savings() from public;
