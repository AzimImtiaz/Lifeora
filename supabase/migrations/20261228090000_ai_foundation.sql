-- AI: who may use it, how much, and a count of what was used. Questions and answers are never stored.
-- Only the server function "ai" can call the functions below. It checks the sign-in first.

-- One row. Change it in the SQL editor; it applies to the next request.
create table private.ai_settings (
  only_row boolean primary key default true check (only_row),
  enabled boolean not null default true,
  user_per_minute integer not null default 3 check (user_per_minute >= 0),
  user_per_day integer not null default 10 check (user_per_day >= 0),
  -- For all users together, because Google's free allowance belongs to the whole project.
  everyone_per_day integer not null default 200 check (everyone_per_day >= 0)
);
insert into private.ai_settings default values;

-- Nobody has access until the owner of the project adds an account here.
create table private.ai_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table private.ai_settings enable row level security;
alter table private.ai_access enable row level security;
revoke all on private.ai_settings, private.ai_access from public, anon, authenticated;

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  feature text not null check (feature ~ '^[a-z_]{1,40}$'),
  -- started: no result was reported, for example because the server stopped halfway.
  status text not null default 'started' check (status in ('started', 'done', 'blocked', 'failed')),
  provider text check (char_length(provider) <= 40),
  model text check (char_length(model) <= 80),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  created_at timestamptz not null default now()
);
create index on public.ai_usage (user_id, created_at);
create index on public.ai_usage (created_at);

-- Users read their own counts and change nothing, so nobody can reset a limit.
alter table public.ai_usage enable row level security;
create policy "Users read only their own rows" on public.ai_usage for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.ai_usage from public, anon, authenticated;
grant select on public.ai_usage to authenticated;
grant all on public.ai_usage to service_role;

-- What one person may still do today. The day is Google's: it starts at midnight in California.
create function public.ai_status(person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'allowed', s.enabled and exists (select 1 from private.ai_access a where a.user_id = person),
    'per_day', s.user_per_day,
    'remaining', greatest(0, s.user_per_day - (
      -- A request that failed on the way does not use up the person's own allowance.
      select count(*) from public.ai_usage u where u.user_id = person and u.created_at >= d.start and u.status <> 'failed'))::integer,
    'resets_at', (date_trunc('day', now() at time zone 'America/Los_Angeles') + interval '1 day') at time zone 'America/Los_Angeles')
  from private.ai_settings s,
    lateral (select date_trunc('day', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles' as start) d
$$;

-- Counts a request before it is sent, or says why it may not be sent. One at a time, so requests sent together cannot slip past a limit.
create function public.reserve_ai_request(person uuid, for_feature text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  limits private.ai_settings;
  status jsonb;
  request uuid;
  day_start timestamptz := date_trunc('day', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
begin
  perform pg_advisory_xact_lock(hashtext('lifeora.ai'));
  select * into strict limits from private.ai_settings;
  status := public.ai_status(person);
  if not (status ->> 'allowed')::boolean then
    return status || '{"refused":"no_access"}';
  end if;
  -- clock_timestamp: a request that waited for the lock counts from now, not from when it arrived.
  if (select count(*) from public.ai_usage u where u.user_id = person and u.created_at > clock_timestamp() - interval '1 minute') >= limits.user_per_minute then
    return status || '{"refused":"too_fast"}';
  end if;
  if (status ->> 'remaining')::integer <= 0 then
    return status || '{"refused":"daily_limit"}';
  end if;
  if (select count(*) from public.ai_usage u where u.created_at >= day_start) >= limits.everyone_per_day then
    return status || '{"refused":"everyone_limit"}';
  end if;
  -- Old counts have no use.
  delete from public.ai_usage u where u.user_id = person and u.created_at < now() - interval '90 days';
  insert into public.ai_usage (user_id, feature, created_at) values (person, for_feature, clock_timestamp()) returning id into request;
  return public.ai_status(person) || jsonb_build_object('request', request);
end $$;

-- Records how a request ended. Works once per request.
create function public.finish_ai_request(request uuid, outcome text, used_provider text, used_model text, tokens_in integer, tokens_out integer) returns void
language sql security definer set search_path = '' as $$
  update public.ai_usage u
  set status = outcome, provider = used_provider, model = used_model, input_tokens = greatest(0, tokens_in), output_tokens = greatest(0, tokens_out)
  where u.id = request and u.status = 'started'
$$;

revoke execute on function public.ai_status(uuid), public.reserve_ai_request(uuid, text), public.finish_ai_request(uuid, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_status(uuid), public.reserve_ai_request(uuid, text), public.finish_ai_request(uuid, text, text, text, integer, integer) to service_role;
