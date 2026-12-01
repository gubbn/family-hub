begin;

create table public.calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  user_id uuid not null,
  provider text not null check (provider in ('google', 'outlook', 'icloud')),
  display_name text check (char_length(btrim(display_name)) between 1 and 60),
  feed_url text not null check (char_length(feed_url) between 1 and 2048),
  contents text not null check (octet_length(contents) between 1 and 2097152),
  last_synced_at timestamptz not null,
  next_sync_at timestamptz not null,
  sync_failed_at timestamptz,
  revision uuid not null default gen_random_uuid(),
  unique (household_id, user_id),
  foreign key (household_id, user_id) references public.household_memberships(household_id, user_id) on delete cascade
);

create index calendar_feeds_next_sync_idx on public.calendar_feeds (next_sync_at);
alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from public, anon, authenticated;
grant select (id, household_id, user_id, provider, display_name, contents, last_synced_at, sync_failed_at)
  on public.calendar_feeds to authenticated;
grant select, insert, update, delete on public.calendar_feeds to service_role;

create policy "Household members read synced calendar schedules" on public.calendar_feeds
  for select to authenticated using (private.is_household_member(household_id));

create function public.can_manage_calendar_feed(target_household_id uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select private.is_parent_unlocked(target_household_id)
$$;
revoke all on function public.can_manage_calendar_feed(uuid) from public, anon, authenticated;
grant execute on function public.can_manage_calendar_feed(uuid) to authenticated;

create function public.claim_calendar_feeds()
returns table (id uuid, feed_url text, revision uuid)
language sql
set search_path = ''
as $$
  with due as (
    select feed.id from public.calendar_feeds feed
    where feed.next_sync_at <= now()
    order by feed.next_sync_at, feed.id
    limit 24
    for update skip locked
  )
  update public.calendar_feeds feed
  set next_sync_at = now() + interval '15 minutes', revision = gen_random_uuid()
  from due where feed.id = due.id
  returning feed.id, feed.feed_url, feed.revision
$$;
revoke all on function public.claim_calendar_feeds() from public, anon, authenticated;
grant execute on function public.claim_calendar_feeds() to service_role;

create function private.calendar_sync_token_matches(dispatch_token text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets secret
    where secret.name = 'family_hub_calendar_dispatch_token' and secret.decrypted_secret = dispatch_token
  )
$$;
revoke all on function private.calendar_sync_token_matches(text) from public, anon, authenticated;
grant execute on function private.calendar_sync_token_matches(text) to service_role;

create function public.calendar_sync_token_matches(dispatch_token text)
returns boolean
language sql stable
set search_path = ''
as $$
  select private.calendar_sync_token_matches(dispatch_token)
$$;
revoke all on function public.calendar_sync_token_matches(text) from public, anon, authenticated;
grant execute on function public.calendar_sync_token_matches(text) to service_role;

create function private.queue_calendar_sync()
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
  where worker.name = 'family_hub_calendar_sync_worker_url'
    and exists (select 1 from public.calendar_feeds where next_sync_at <= now())
$$;
revoke all on function private.queue_calendar_sync() from public, anon, authenticated;

commit;
