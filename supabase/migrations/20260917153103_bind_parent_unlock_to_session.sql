begin;

alter table private.parent_unlocks
  add column session_id uuid;

-- Existing unlocks were created without a session identifier and must not
-- carry over after this security change.
delete from private.parent_unlocks;

alter table private.parent_unlocks
  alter column session_id set not null;

alter table private.parent_unlocks
  drop constraint parent_unlocks_pkey;

alter table private.parent_unlocks
  add primary key (household_id, user_id, session_id);

create or replace function private.is_parent_unlocked(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_household_parent(target_household_id)
    and exists (
      select 1
      from private.parent_unlocks pu
      where pu.household_id = target_household_id
        and pu.user_id = (select auth.uid())
        and pu.session_id::text = (select auth.jwt() ->> 'session_id')
        and pu.expires_at > now()
    )
$$;

create or replace function public.unlock_parent_zone(
  target_household_id uuid,
  parent_pin text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_session_id uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  stored_hash text;
begin
  if current_user_id is null
    or current_session_id is null
    or not private.is_household_parent(target_household_id) then
    return false;
  end if;

  select h.parent_pin_hash
  into stored_hash
  from public.households h
  where h.id = target_household_id;

  if stored_hash is null
    or extensions.crypt(parent_pin, stored_hash) <> stored_hash then
    return false;
  end if;

  insert into private.parent_unlocks (
    household_id,
    user_id,
    session_id,
    expires_at
  )
  values (
    target_household_id,
    current_user_id,
    current_session_id,
    now() + interval '15 minutes'
  )
  on conflict (household_id, user_id, session_id)
  do update set expires_at = excluded.expires_at;

  return true;
end
$$;

create or replace function public.lock_parent_zone(target_household_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.parent_unlocks
  where household_id = target_household_id
    and user_id = (select auth.uid())
    and session_id::text = (select auth.jwt() ->> 'session_id')
$$;

commit;
