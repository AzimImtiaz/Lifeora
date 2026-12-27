-- How the app looks for each user. Profiles already have per-user security, so both follow the user to every device.
-- '{}' means nothing was chosen yet. The app checks every value it reads and falls back to its own defaults.
alter table public.profiles
  add column appearance jsonb not null default '{}'
    check (jsonb_typeof(appearance) = 'object' and pg_column_size(appearance) <= 4000),
  add column saved_themes jsonb not null default '[]'
    check (case when jsonb_typeof(saved_themes) = 'array' then jsonb_array_length(saved_themes) <= 20 and pg_column_size(saved_themes) <= 60000 else false end);
