-- Food: names, meals of the day, servings, more nutrients, saved foods, planning, and separate water entries.

-- Recreated below, because the type of a column it uses changes.
drop view public.daily_metrics;

create domain public.meal_type as text check (value in ('breakfast', 'lunch', 'dinner', 'snack'));
-- The total of an entry: up to 1 decimal per serving times a quantity with up to 2.
create domain public.nutrient_total as numeric(10, 3) check (value >= 0);

-- A food or a whole meal the user saved. All values are typed by the user, for one serving. Empty means unknown.
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  category public.short_text,
  serving public.short_text,
  calories numeric(6, 1) check (calories >= 0),
  protein_g numeric(6, 1) check (protein_g >= 0),
  carbs_g numeric(6, 1) check (carbs_g >= 0),
  fat_g numeric(6, 1) check (fat_g >= 0),
  fiber_g numeric(6, 1) check (fiber_g >= 0),
  estimated boolean not null default false,
  favorite boolean not null default false,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

-- Something the user intends to eat on a day.
create table public.planned_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  food_id uuid,
  planned_on date not null,
  meal_type public.meal_type not null,
  name public.short_text not null,
  serving public.short_text,
  quantity numeric(6, 2) not null default 1 check (quantity > 0),
  calories public.nutrient_total,
  protein_g public.nutrient_total,
  carbs_g public.nutrient_total,
  fat_g public.nutrient_total,
  fiber_g public.nutrient_total,
  estimated boolean not null default false,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, food_id) references public.foods (user_id, id) on delete set null (food_id)
);
create index on public.planned_meals (user_id, planned_on);
create index on public.planned_meals (user_id, food_id);

-- A reusable plan. Its items are for day 1 to 7 and are copied to real dates when it is used.
create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.meal_plan_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null,
  food_id uuid,
  day smallint not null default 1 check (day between 1 and 7),
  meal_type public.meal_type not null,
  name public.short_text not null,
  serving public.short_text,
  quantity numeric(6, 2) not null default 1 check (quantity > 0),
  calories public.nutrient_total,
  protein_g public.nutrient_total,
  carbs_g public.nutrient_total,
  fat_g public.nutrient_total,
  fiber_g public.nutrient_total,
  estimated boolean not null default false,
  notes public.long_text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, plan_id) references public.meal_plans (user_id, id) on delete cascade,
  foreign key (user_id, food_id) references public.foods (user_id, id) on delete set null (food_id)
);
create index on public.meal_plan_items (user_id, plan_id, day);
create index on public.meal_plan_items (user_id, food_id);

-- Earlier entries keep their totals. Their name and meal stay empty, because they were never recorded.
alter table public.meals
  alter column calories type numeric(10, 3),
  alter column protein_g type numeric(10, 3),
  -- An unknown value is empty from now on, not 0.
  alter column calories drop not null,
  alter column calories drop default,
  alter column protein_g drop not null,
  alter column protein_g drop default,
  add column food_id uuid,
  add column planned_id uuid,
  add column meal_type public.meal_type,
  add column eaten_at time,
  add column name public.short_text,
  add column serving public.short_text,
  add column quantity numeric(6, 2) not null default 1 check (quantity > 0),
  add column carbs_g public.nutrient_total,
  add column fat_g public.nutrient_total,
  add column fiber_g public.nutrient_total,
  add column estimated boolean not null default false,
  add foreign key (user_id, food_id) references public.foods (user_id, id) on delete set null (food_id),
  add foreign key (user_id, planned_id) references public.planned_meals (user_id, id) on delete set null (planned_id),
  -- A planned meal is eaten once.
  add unique (user_id, planned_id);
create index on public.meals (user_id, food_id);

create table public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  drunk_on date not null,
  drunk_at time,
  amount_ml integer not null check (amount_ml between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.water_logs (user_id, drunk_on);

select private.protect_table(t) from unnest(array[
  'public.foods', 'public.planned_meals', 'public.meal_plans', 'public.meal_plan_items', 'public.water_logs'
]::regclass[]) as t;

-- The buttons for adding water with one press.
alter table public.profiles add column water_sizes_ml integer[] not null default '{250,500}' check (
  cardinality(water_sizes_ml) between 1 and 6 and array_position(water_sizes_ml, null) is null
  and 1 <= all (water_sizes_ml) and 10000 >= all (water_sizes_ml)
);

create view public.daily_metrics with (security_invoker = true) as
  select user_id, day, metric, sum(amount) as amount
  from (
    select user_id, studied_on as day, 'study_minutes' as metric, minutes::numeric as amount from public.study_sessions
    union all select user_id, worked_on, 'research_minutes', minutes from public.research_sessions
    union all select user_id, eaten_on, 'calories', coalesce(calories, 0) from public.meals
    union all select user_id, eaten_on, 'protein_g', coalesce(protein_g, 0) from public.meals
    union all select user_id, eaten_on, 'water_l', water_l from public.meals
    union all select user_id, drunk_on, 'water_l', amount_ml / 1000.0 from public.water_logs
    union all select user_id, performed_on, 'workouts', 1 from public.workouts where completed
    union all select user_id, done_on, 'habits_done', 1 from public.habit_logs
    union all select user_id, completed_on, 'tasks_done', 1 from public.tasks where completed_on is not null
  ) as entries
  group by user_id, day, metric;

-- Totals for each day with food or water. A nutrient is empty when no entry of that day has it.
create view public.nutrition_days with (security_invoker = true) as
  select user_id, day, sum(entries) as entries,
    sum(calories) as calories, sum(protein_g) as protein_g, sum(carbs_g) as carbs_g, sum(fat_g) as fat_g, sum(fiber_g) as fiber_g,
    sum(water_ml) as water_ml, sum(estimates) as estimates, sum(unknown) as unknown
  from (
    select user_id, eaten_on as day, 1 as entries, calories, protein_g, carbs_g, fat_g, fiber_g, nullif(water_l * 1000, 0) as water_ml,
      estimated::int as estimates, (calories is null)::int as unknown
    from public.meals
    union all
    select user_id, drunk_on, 0, null, null, null, null, null, amount_ml, 0, 0 from public.water_logs
  ) as entries
  group by user_id, day;

-- Planned meals with the diary entry that was made from each, if any.
create view public.planned_meal_status with (security_invoker = true) as
  select p.user_id, p.id, p.food_id, p.planned_on, p.meal_type, p.name, p.serving, p.quantity,
    p.calories, p.protein_g, p.carbs_g, p.fat_g, p.fiber_g, p.estimated, p.notes, p.created_at, m.id as eaten_id
  from public.planned_meals p
  left join public.meals m on m.user_id = p.user_id and m.planned_id = p.id;

revoke all on public.daily_metrics, public.nutrition_days, public.planned_meal_status from public, anon, authenticated;
grant select on public.daily_metrics, public.nutrition_days, public.planned_meal_status to authenticated, service_role;

-- Daily food and water targets are kept in goals, one for each nutrient. An empty target removes it.
create function public.save_food_targets(targets jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  wanted record;
begin
  for wanted in
    select m.metric, m.title, m.unit, (targets ->> m.metric)::numeric as target
    from (values
      ('calories', 'Daily calories', 'kcal'), ('protein_g', 'Daily protein', 'g'), ('carbs_g', 'Daily carbohydrates', 'g'),
      ('fat_g', 'Daily fat', 'g'), ('fiber_g', 'Daily fiber', 'g'), ('water_ml', 'Daily water', 'ml')
    ) as m (metric, title, unit)
  loop
    if wanted.target is null then
      delete from public.goals g
      where g.user_id = (select auth.uid()) and g.module = 'food' and g.period = 'daily' and g.status = 'active' and g.metric = wanted.metric;
    else
      update public.goals g set target = wanted.target
      where g.user_id = (select auth.uid()) and g.module = 'food' and g.period = 'daily' and g.status = 'active' and g.metric = wanted.metric;
      if not found then
        insert into public.goals (title, module, metric, target, unit, period)
        values (wanted.title, 'food', wanted.metric, wanted.target, wanted.unit, 'daily');
      end if;
    end if;
  end loop;
end $$;

-- Saves days of the planner as a reusable plan, whole or not at all.
create function public.save_days_as_meal_plan(plan_name text, from_day date, to_day date) returns uuid
language plpgsql set search_path = '' as $$
declare
  saved uuid;
begin
  insert into public.meal_plans (name) values (plan_name) returning id into saved;
  insert into public.meal_plan_items (plan_id, food_id, day, meal_type, name, serving, quantity, calories, protein_g, carbs_g, fat_g, fiber_g, estimated, notes)
  select saved, p.food_id, p.planned_on - from_day + 1, p.meal_type, p.name, p.serving, p.quantity, p.calories, p.protein_g, p.carbs_g, p.fat_g, p.fiber_g, p.estimated, p.notes
  from public.planned_meals p
  where p.user_id = (select auth.uid()) and p.planned_on between from_day and to_day
  order by p.planned_on, p.created_at;
  if not found then
    raise exception 'There are no planned meals in these days.' using errcode = '23514';
  end if;
  return saved;
end $$;

revoke execute on function public.save_food_targets(jsonb), public.save_days_as_meal_plan(text, date, date) from public, anon;
grant execute on function public.save_food_targets(jsonb), public.save_days_as_meal_plan(text, date, date) to authenticated;
