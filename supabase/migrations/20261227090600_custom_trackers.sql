-- Custom Tracker Builder. A record stores its values as {"<field id>": value}, so renaming a
-- field never touches history. The database checks each value against the field's type.

create table public.tracker_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name public.short_text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.trackers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid,
  name public.short_text not null,
  description public.long_text not null default '',
  frequency text not null default 'daily' check (frequency in ('daily', 'weekly', 'monthly', 'custom')),
  every_days smallint check (every_days between 1 and 366),
  position integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  check ((frequency = 'custom') = (every_days is not null)),
  foreign key (user_id, category_id) references public.tracker_categories (user_id, id) on delete set null (category_id)
);
create index on public.trackers (user_id, category_id);

create table public.tracker_fields (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tracker_id uuid not null,
  label public.short_text not null,
  type text not null check (type in ('text', 'long_text', 'number', 'currency', 'date', 'time', 'checkbox', 'dropdown')),
  required boolean not null default false,
  unit public.short_text,
  options jsonb not null default '[]',
  position integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, tracker_id, id),
  constraint tracker_field_options check (
    case when type = 'dropdown'
      then jsonb_typeof(options) = 'array' and options <> '[]'
        and not jsonb_path_exists(options, 'strict $[*] ? (@.type() != "string" || @ == "")', '{}', true)
      else options = '[]' end
  ),
  foreign key (user_id, tracker_id) references public.trackers (user_id, id) on delete cascade
);

create table public.tracker_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tracker_id uuid not null,
  recorded_on date not null,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, tracker_id) references public.trackers (user_id, id) on delete cascade
);
create index on public.tracker_records (user_id, tracker_id, recorded_on);

create function private.keep_field_type() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.type <> old.type or new.tracker_id <> old.tracker_id then
    raise exception 'A field cannot change its type or tracker. Archive it and add a new one.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger keep_field_type before update on public.tracker_fields
  for each row execute function private.keep_field_type();

create function private.is_valid_field_value(field_type text, options jsonb, value jsonb) returns boolean
language sql stable set search_path = '' as $$
  select case field_type
    when 'text' then jsonb_typeof(value) = 'string' and char_length(value #>> '{}') <= 500
    when 'long_text' then jsonb_typeof(value) = 'string' and char_length(value #>> '{}') <= 10000
    when 'number' then jsonb_typeof(value) = 'number'
    when 'currency' then case when jsonb_typeof(value) = 'number'
      then (value #>> '{}')::numeric = round((value #>> '{}')::numeric, 2) and abs((value #>> '{}')::numeric) < 1e12
      else false end
    when 'date' then jsonb_typeof(value) = 'string' and value #>> '{}' ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(value #>> '{}', 'date')
    when 'time' then jsonb_typeof(value) = 'string' and value #>> '{}' ~ '^([01]\d|2[0-3]):[0-5]\d$'
    when 'checkbox' then jsonb_typeof(value) = 'boolean'
    when 'dropdown' then jsonb_typeof(value) = 'string' and options ? (value #>> '{}')
    else false
  end
$$;

-- Values that an edit leaves unchanged are not checked again, so old records stay
-- editable after their tracker changes.
create function private.check_tracker_record() returns trigger
language plpgsql set search_path = '' as $$
declare
  previous jsonb := '{}';
  field record;
  value jsonb;
begin
  if tg_op = 'UPDATE' then
    if new.tracker_id <> old.tracker_id then
      raise exception 'A record cannot move to another tracker.' using errcode = '23514';
    end if;
    previous := old.data;
  end if;
  if jsonb_typeof(new.data) <> 'object' then
    raise exception 'Record data must be an object.' using errcode = '23514';
  end if;
  if exists (
    select 1 from jsonb_object_keys(new.data) as key
    where not previous ? key
      and not exists (select 1 from public.tracker_fields f where f.user_id = new.user_id and f.tracker_id = new.tracker_id and f.id::text = key)
  ) then
    raise exception 'Record data contains a field that is not part of this tracker.' using errcode = '23514';
  end if;
  for field in
    select f.id, f.label, f.type, f.required, f.options, f.archived from public.tracker_fields f
    where f.user_id = new.user_id and f.tracker_id = new.tracker_id
  loop
    value := new.data -> field.id::text;
    continue when tg_op = 'UPDATE' and value is not distinct from previous -> field.id::text;
    if value is null or value in ('null'::jsonb, '""'::jsonb) then
      if field.required and not field.archived then
        raise exception '% is required.', field.label using errcode = '23514';
      end if;
    elsif not private.is_valid_field_value(field.type, field.options, value) then
      raise exception '% has a value that does not match its type (%).', field.label, field.type using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;
create trigger check_tracker_record before insert or update on public.tracker_records
  for each row execute function private.check_tracker_record();

select private.protect_table(t) from unnest(array[
  'public.tracker_categories', 'public.trackers', 'public.tracker_fields', 'public.tracker_records'
]::regclass[]) as t;

revoke execute on all functions in schema private from public;
-- The record check runs with the signed-in user's own rights and calls this one helper.
grant usage on schema private to authenticated, service_role;
grant execute on function private.is_valid_field_value(text, jsonb, jsonb) to authenticated, service_role;
