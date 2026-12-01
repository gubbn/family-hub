begin;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create table public.calendar_imports (
  household_id uuid primary key references public.households(id) on delete cascade,
  file_name text not null check (char_length(btrim(file_name)) between 1 and 255),
  contents text not null check (octet_length(contents) between 1 and 2097152),
  imported_at timestamptz not null default now()
);

alter table public.calendar_imports enable row level security;
revoke all on public.calendar_imports from anon, authenticated;
grant select, insert, update, delete on public.calendar_imports to authenticated;
grant select on public.calendar_imports to service_role;

create policy "Household members read their calendar" on public.calendar_imports
  for select to authenticated using (private.is_household_member(household_id));
create policy "Unlocked parents import a calendar" on public.calendar_imports
  for insert to authenticated with check (private.is_parent_unlocked(household_id));
create policy "Unlocked parents replace their calendar" on public.calendar_imports
  for update to authenticated using (private.is_parent_unlocked(household_id))
  with check (private.is_parent_unlocked(household_id));
create policy "Unlocked parents remove their calendar" on public.calendar_imports
  for delete to authenticated using (private.is_parent_unlocked(household_id));

create table public.calendar_push_settings (
  singleton boolean primary key default true check (singleton),
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{87}$')
);

alter table public.calendar_push_settings enable row level security;
revoke all on public.calendar_push_settings from anon, authenticated;
grant select on public.calendar_push_settings to authenticated;
grant select on public.calendar_push_settings to service_role;
create policy "Signed-in users read the calendar public key" on public.calendar_push_settings
  for select to authenticated using (true);

create function private.is_calendar_time_zone(zone_name text)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = zone_name)
$$;
revoke all on function private.is_calendar_time_zone(text) from public;
grant execute on function private.is_calendar_time_zone(text) to authenticated;

create table public.calendar_reminders (
  endpoint text primary key check (char_length(endpoint) <= 2048 and endpoint ~ '^https://[^/]+/.+'),
  household_id uuid not null,
  user_id uuid not null,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_secret text not null check (auth_secret ~ '^[A-Za-z0-9_-]{22}$'),
  scope text not null check (scope in ('today', 'tomorrow', 'week')),
  reminder_time time not null check (
    extract(hour from reminder_time) < 24 and extract(minute from reminder_time)::integer % 15 = 0
    and extract(second from reminder_time) = 0
  ),
  time_zone text not null check (char_length(time_zone) between 1 and 100),
  created_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  last_sent_on date,
  foreign key (household_id, user_id) references public.household_memberships(household_id, user_id) on delete cascade
);

create index calendar_reminders_household_user_idx on public.calendar_reminders (household_id, user_id);
alter table public.calendar_reminders enable row level security;
revoke all on public.calendar_reminders from anon, authenticated;
grant select, delete on public.calendar_reminders to authenticated;
grant insert (endpoint, household_id, user_id, p256dh, auth_secret, scope, reminder_time, time_zone),
  update (endpoint, household_id, user_id, p256dh, auth_secret, scope, reminder_time, time_zone)
  on public.calendar_reminders to authenticated;
grant select, update, delete on public.calendar_reminders to service_role;

create policy "Users read their device reminders" on public.calendar_reminders
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Unlocked parents enable their device reminders" on public.calendar_reminders
  for insert to authenticated with check (
    user_id = (select auth.uid()) and private.is_parent_unlocked(household_id)
    and private.is_calendar_time_zone(time_zone)
  );
create policy "Unlocked parents update their device reminders" on public.calendar_reminders
  for update to authenticated using (user_id = (select auth.uid()) and private.is_parent_unlocked(household_id))
  with check (user_id = (select auth.uid()) and private.is_parent_unlocked(household_id)
    and private.is_calendar_time_zone(time_zone));
create policy "Users turn off their device reminders" on public.calendar_reminders
  for delete to authenticated using (user_id = (select auth.uid()));

create function public.claim_calendar_reminders()
returns setof public.calendar_reminders
language sql
set search_path = ''
as $$
  with due as (
    select reminder.endpoint
    from public.calendar_reminders reminder
    cross join lateral (select now() at time zone reminder.time_zone as local_now) clock
    where reminder.last_sent_on is distinct from clock.local_now::date
      and (reminder.last_attempt_at is null or reminder.last_attempt_at < now() - interval '10 minutes')
      and clock.local_now::time >= reminder.reminder_time
      and reminder.created_at < (clock.local_now::date + reminder.reminder_time) at time zone reminder.time_zone
    order by reminder.last_attempt_at nulls first, reminder.endpoint
    limit 40
    for update of reminder skip locked
  )
  update public.calendar_reminders reminder
  set last_attempt_at = now()
  from due where reminder.endpoint = due.endpoint
  returning reminder.*
$$;

revoke all on function public.claim_calendar_reminders() from public, anon, authenticated;
grant execute on function public.claim_calendar_reminders() to service_role;

create function private.calendar_push_config(dispatch_token text)
returns table (public_key text, private_key text)
language sql stable security definer
set search_path = ''
as $$
  select settings.public_key, vapid.decrypted_secret
  from public.calendar_push_settings settings
  join vault.decrypted_secrets vapid on vapid.name = 'family_hub_vapid_private_key'
  where exists (
    select 1 from vault.decrypted_secrets token
    where token.name = 'family_hub_calendar_dispatch_token' and token.decrypted_secret = dispatch_token
  )
$$;

revoke all on function private.calendar_push_config(text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.calendar_push_config(text) to service_role;

create function public.calendar_push_config(dispatch_token text)
returns table (public_key text, private_key text)
language sql stable
set search_path = ''
as $$
  select * from private.calendar_push_config(dispatch_token)
$$;

revoke all on function public.calendar_push_config(text) from public, anon, authenticated;
grant execute on function public.calendar_push_config(text) to service_role;

create function private.queue_calendar_reminders()
returns void
language sql
set search_path = ''
as $$
  select net.http_post(
    url := worker.decrypted_secret,
    headers := jsonb_build_object('Authorization', 'Bearer ' || token.decrypted_secret),
    timeout_milliseconds := 60000
  )
  from vault.decrypted_secrets worker
  join vault.decrypted_secrets token on token.name = 'family_hub_calendar_dispatch_token'
  where worker.name = 'family_hub_calendar_worker_url'
    and exists (select 1 from public.calendar_reminders)
$$;

revoke all on function private.queue_calendar_reminders() from public, anon, authenticated;

commit;
