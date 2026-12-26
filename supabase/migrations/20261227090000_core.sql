-- Shared types, the per-user protection helper, and profiles.
-- Requires PostgreSQL 16 or newer (new Supabase projects qualify).

create schema if not exists private;
revoke all on schema private from public;

create domain public.short_text as text check (char_length(btrim(value)) between 1 and 200);
create domain public.long_text as text check (char_length(value) <= 10000);
create domain public.currency_code as text check (value ~ '^[A-Z]{3}$');
create domain public.money_amount as numeric(14, 2) check (value > 0);
-- 0 is Sunday, 6 is Saturday.
create domain public.weekday_list as smallint[] check (value <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]);

create function private.touch_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;

-- Every table that holds user data goes through this one function, so none can be
-- left open by accident. The table needs user_id, created_at and updated_at columns.
create function private.protect_table(target regclass) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('alter table %s enable row level security', target);
  execute format(
    'create policy "Users manage only their own rows" on %s for all to authenticated
       using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', target);
  execute format('revoke all on %s from public, anon, authenticated', target);
  execute format('grant select, insert, update, delete on %s to authenticated', target);
  execute format('grant all on %s to service_role', target);
  execute format('create trigger touch_row before update on %s for each row execute function private.touch_row()', target);
end $$;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name public.short_text,
  currency public.currency_code not null default 'BDT',
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  week_starts_on smallint not null default 0 check (week_starts_on between 0 and 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.protect_table('public.profiles');
-- Profiles are created and removed together with the account, never by the client.
revoke insert, delete on public.profiles from authenticated;

create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Sign-up metadata comes from the client, so it is trimmed to fit and never blocks sign-up.
  insert into public.profiles (user_id, display_name)
  values (new.id, nullif(btrim(left(btrim(new.raw_user_meta_data ->> 'display_name'), 80)), ''))
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger create_profile after insert on auth.users
  for each row execute function private.create_profile();

-- Accounts that existed before this migration.
insert into public.profiles (user_id) select id from auth.users on conflict (user_id) do nothing;

revoke execute on all functions in schema private from public;
