begin;

alter table public.family_members add column profile_state text not null default 'active'
  check (profile_state in ('active', 'paused', 'removed'));

-- Keep profile references intact for past activity, including points and rewards.
create function private.require_active_family_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  profile_id uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
  if profile_id is not null and not exists (
    select 1 from public.family_members profile
    where profile.id = profile_id and profile.household_id = new.household_id
      and profile.profile_state = 'active'
  ) then
    raise exception 'Choose an active family profile.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.require_active_family_profile() from public, anon, authenticated;

create trigger require_active_profile_for_chore_completion
  before insert or update of completed_by on public.chore_completions
  for each row execute function private.require_active_family_profile('completed_by');

create trigger require_active_profile_for_routine_completion
  before insert or update of family_member_id on public.routine_step_completions
  for each row execute function private.require_active_family_profile('family_member_id');

create trigger require_active_profile_for_meal_rating
  before insert or update on public.meal_ratings
  for each row execute function private.require_active_family_profile('family_member_id');

create trigger require_active_profile_for_reward_request
  before insert or update of family_member_id on public.reward_requests
  for each row execute function private.require_active_family_profile('family_member_id');

commit;
