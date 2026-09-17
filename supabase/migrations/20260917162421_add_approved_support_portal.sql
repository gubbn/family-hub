begin;

create table if not exists private.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table private.platform_admins
  add column if not exists can_manage_tickets boolean not null default false,
  add column if not exists can_simulate_households boolean not null default false,
  add column if not exists can_manage_admins boolean not null default false;

-- Bootstrap only the account the product owner previously approved. Existing
-- legacy platform-admin rows do not inherit any new portal permission.
insert into private.platform_admins (
  user_id,
  created_by,
  can_manage_tickets,
  can_simulate_households,
  can_manage_admins
)
select
  u.id,
  u.id,
  true,
  true,
  true
from auth.users u
where lower(u.email) = lower('gubbnikki@gmail.com')
on conflict (user_id)
do update set
  can_manage_tickets = true,
  can_simulate_households = true,
  can_manage_admins = true;

create index if not exists platform_admins_created_by_idx
  on private.platform_admins(created_by)
  where created_by is not null;

create table if not exists private.admin_support_audit_log (
  id bigint generated always as identity primary key,
  admin_user_id uuid not null,
  household_id uuid references public.households(id) on delete set null,
  support_code text not null check (char_length(support_code) between 1 and 100),
  reason text not null check (char_length(reason) between 10 and 500),
  success boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists admin_support_audit_admin_created_idx
  on private.admin_support_audit_log(admin_user_id, created_at desc);

create index if not exists admin_support_audit_household_created_idx
  on private.admin_support_audit_log(household_id, created_at desc)
  where household_id is not null;

alter table private.support_tickets
  add column if not exists internal_notes text,
  add column if not exists last_updated_by uuid,
  add column if not exists resolved_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'support_tickets_last_updated_by_fkey'
      and conrelid = 'private.support_tickets'::regclass
  ) then
    alter table private.support_tickets
      add constraint support_tickets_last_updated_by_fkey
      foreign key (last_updated_by) references auth.users(id) on delete set null;
  end if;
end
$$;

create index if not exists support_tickets_status_created_id_idx
  on private.support_tickets(status, created_at desc, id desc);

create index if not exists support_tickets_last_updated_by_idx
  on private.support_tickets(last_updated_by)
  where last_updated_by is not null;

create table if not exists private.support_ticket_audit_log (
  id bigint generated always as identity primary key,
  ticket_id uuid references private.support_tickets(id) on delete set null,
  admin_user_id uuid references auth.users(id) on delete set null,
  previous_status text,
  new_status text not null,
  note_changed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists support_ticket_audit_ticket_created_idx
  on private.support_ticket_audit_log(ticket_id, created_at desc)
  where ticket_id is not null;

create table if not exists private.support_permission_audit_log (
  id bigint generated always as identity primary key,
  changed_by uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  target_email text not null,
  permissions jsonb not null,
  action text not null check (action in ('approved', 'updated', 'removed')),
  created_at timestamptz not null default now()
);

create index if not exists support_permission_audit_target_created_idx
  on private.support_permission_audit_log(target_user_id, created_at desc)
  where target_user_id is not null;

alter table private.platform_admins enable row level security;
alter table private.admin_support_audit_log enable row level security;
alter table private.support_ticket_audit_log enable row level security;
alter table private.support_permission_audit_log enable row level security;

revoke all on table private.platform_admins
from public, anon, authenticated;
revoke all on table private.admin_support_audit_log
from public, anon, authenticated;
revoke all on table private.support_ticket_audit_log
from public, anon, authenticated;
revoke all on table private.support_permission_audit_log
from public, anon, authenticated;

create or replace function private.has_platform_permission(permission_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from private.platform_admins pa
      where pa.user_id = (select auth.uid())
        and case permission_name
          when 'tickets' then pa.can_manage_tickets
          when 'simulator' then pa.can_simulate_households
          when 'admins' then pa.can_manage_admins
          else false
        end
    )
$$;

revoke all on function private.has_platform_permission(text)
from public, anon, authenticated;

create or replace function public.support_admin_permissions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'approved', pa.user_id is not null,
    'tickets', coalesce(pa.can_manage_tickets, false),
    'simulator', coalesce(pa.can_simulate_households, false),
    'admins', coalesce(pa.can_manage_admins, false)
  )
  from (select (select auth.uid()) as current_user_id) session_user_context
  left join private.platform_admins pa
    on pa.user_id = session_user_context.current_user_id
$$;

revoke all on function public.support_admin_permissions()
from public, anon;
grant execute on function public.support_admin_permissions()
to authenticated;

create or replace function public.admin_list_support_tickets(
  filter_status text default null,
  result_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_status text := nullif(lower(btrim(coalesce(filter_status, ''))), '');
  safe_limit integer := least(greatest(coalesce(result_limit, 50), 1), 100);
  result jsonb;
begin
  if not private.has_platform_permission('tickets') then
    raise exception using
      errcode = '42501',
      message = 'Support ticket access is not enabled for this account';
  end if;

  if clean_status is not null
    and clean_status not in ('open', 'in_progress', 'resolved', 'closed') then
    raise exception using
      errcode = '22023',
      message = 'Choose a valid ticket status';
  end if;

  select coalesce(
    jsonb_agg(ticket.payload order by ticket.created_at desc),
    '[]'::jsonb
  )
  into result
  from (
    select jsonb_build_object(
      'id', st.id,
      'ticketNumber', st.ticket_number,
      'householdId', st.household_id,
      'contactEmail', st.contact_email,
      'category', st.category,
      'source', st.source,
      'message', st.message,
      'status', st.status,
      'internalNotes', st.internal_notes,
      'createdAt', st.created_at,
      'updatedAt', st.updated_at,
      'resolvedAt', st.resolved_at
    ) as payload,
    st.created_at
    from private.support_tickets st
    where clean_status is null or st.status = clean_status
    order by st.created_at desc, st.id desc
    limit safe_limit
  ) ticket;

  return result;
end
$$;

revoke all on function public.admin_list_support_tickets(text, integer)
from public, anon;
grant execute on function public.admin_list_support_tickets(text, integer)
to authenticated;

create or replace function public.admin_update_support_ticket(
  target_ticket_id uuid,
  new_status text,
  internal_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_admin_id uuid := auth.uid();
  clean_status text := lower(btrim(coalesce(new_status, '')));
  clean_note text := btrim(coalesce(internal_note, ''));
  previous_status text;
  result jsonb;
begin
  if not private.has_platform_permission('tickets') then
    raise exception using
      errcode = '42501',
      message = 'Support ticket access is not enabled for this account';
  end if;

  if clean_status not in ('open', 'in_progress', 'resolved', 'closed') then
    raise exception using
      errcode = '22023',
      message = 'Choose a valid ticket status';
  end if;

  if char_length(clean_note) > 4000 then
    raise exception using
      errcode = '22023',
      message = 'Internal notes cannot exceed 4000 characters';
  end if;

  select st.status
  into previous_status
  from private.support_tickets st
  where st.id = target_ticket_id
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Support ticket was not found';
  end if;

  update private.support_tickets st
  set status = clean_status,
      internal_notes = nullif(clean_note, ''),
      last_updated_by = current_admin_id,
      updated_at = now(),
      resolved_at = case
        when clean_status in ('resolved', 'closed') then coalesce(st.resolved_at, now())
        else null
      end
  where st.id = target_ticket_id;

  insert into private.support_ticket_audit_log (
    ticket_id,
    admin_user_id,
    previous_status,
    new_status,
    note_changed
  )
  values (
    target_ticket_id,
    current_admin_id,
    previous_status,
    clean_status,
    true
  );

  select jsonb_build_object(
    'id', st.id,
    'ticketNumber', st.ticket_number,
    'status', st.status,
    'internalNotes', st.internal_notes,
    'updatedAt', st.updated_at,
    'resolvedAt', st.resolved_at
  )
  into result
  from private.support_tickets st
  where st.id = target_ticket_id;

  return result;
end
$$;

revoke all on function public.admin_update_support_ticket(uuid, text, text)
from public, anon;
grant execute on function public.admin_update_support_ticket(uuid, text, text)
to authenticated;

create or replace function public.admin_list_support_users()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not private.has_platform_permission('admins') then
    raise exception using
      errcode = '42501',
      message = 'Support access management is not enabled for this account';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'userId', pa.user_id,
      'email', u.email,
      'tickets', pa.can_manage_tickets,
      'simulator', pa.can_simulate_households,
      'admins', pa.can_manage_admins,
      'createdAt', pa.created_at
    ) order by lower(u.email)
  ), '[]'::jsonb)
  into result
  from private.platform_admins pa
  join auth.users u on u.id = pa.user_id;

  return result;
end
$$;

revoke all on function public.admin_list_support_users()
from public, anon;
grant execute on function public.admin_list_support_users()
to authenticated;

create or replace function public.admin_set_support_user(
  target_email text,
  allow_tickets boolean,
  allow_simulator boolean,
  allow_admin_management boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_admin_id uuid := auth.uid();
  clean_email text := lower(btrim(coalesce(target_email, '')));
  target_user_id uuid;
  existing_admin boolean;
  action_name text;
begin
  if not private.has_platform_permission('admins') then
    raise exception using
      errcode = '42501',
      message = 'Support access management is not enabled for this account';
  end if;

  select u.id
  into target_user_id
  from auth.users u
  where lower(u.email) = clean_email
  limit 1;

  if target_user_id is null then
    raise exception using
      errcode = 'P0002',
      message = 'That email must sign up for Family Hub before access can be approved';
  end if;

  select exists (
    select 1
    from private.platform_admins pa
    where pa.user_id = target_user_id
  )
  into existing_admin;

  if not coalesce(allow_tickets, false)
    and not coalesce(allow_simulator, false)
    and not coalesce(allow_admin_management, false) then
    if exists (
      select 1
      from private.platform_admins pa
      where pa.user_id = target_user_id
        and pa.can_manage_admins
    ) and not exists (
      select 1
      from private.platform_admins pa
      where pa.user_id <> target_user_id
        and pa.can_manage_admins
    ) then
      raise exception using
        errcode = '22023',
        message = 'You cannot remove the final support access manager';
    end if;

    delete from private.platform_admins
    where user_id = target_user_id;

    action_name := 'removed';
  else
    if not coalesce(allow_admin_management, false)
      and exists (
        select 1
        from private.platform_admins pa
        where pa.user_id = target_user_id
          and pa.can_manage_admins
      ) and not exists (
        select 1
        from private.platform_admins pa
        where pa.user_id <> target_user_id
          and pa.can_manage_admins
      ) then
      raise exception using
        errcode = '22023',
        message = 'You cannot remove the final support access manager';
    end if;

    insert into private.platform_admins (
      user_id,
      created_by,
      can_manage_tickets,
      can_simulate_households,
      can_manage_admins
    )
    values (
      target_user_id,
      current_admin_id,
      coalesce(allow_tickets, false),
      coalesce(allow_simulator, false),
      coalesce(allow_admin_management, false)
    )
    on conflict (user_id)
    do update set
      can_manage_tickets = excluded.can_manage_tickets,
      can_simulate_households = excluded.can_simulate_households,
      can_manage_admins = excluded.can_manage_admins;

    action_name := case when existing_admin then 'updated' else 'approved' end;
  end if;

  insert into private.support_permission_audit_log (
    changed_by,
    target_user_id,
    target_email,
    permissions,
    action
  )
  values (
    current_admin_id,
    target_user_id,
    clean_email,
    jsonb_build_object(
      'tickets', coalesce(allow_tickets, false),
      'simulator', coalesce(allow_simulator, false),
      'admins', coalesce(allow_admin_management, false)
    ),
    action_name
  );

  return jsonb_build_object(
    'userId', target_user_id,
    'email', clean_email,
    'tickets', coalesce(allow_tickets, false),
    'simulator', coalesce(allow_simulator, false),
    'admins', coalesce(allow_admin_management, false),
    'removed', action_name = 'removed'
  );
end
$$;

revoke all on function public.admin_set_support_user(text, boolean, boolean, boolean)
from public, anon;
grant execute on function public.admin_set_support_user(text, boolean, boolean, boolean)
to authenticated;

create or replace function public.admin_household_snapshot(
  target_support_code text,
  support_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_admin_id uuid := auth.uid();
  clean_code text := btrim(coalesce(target_support_code, ''));
  clean_reason text := btrim(coalesce(support_reason, ''));
  target_household_id uuid;
  target_household public.households%rowtype;
  result jsonb;
begin
  if not private.has_platform_permission('simulator') then
    raise exception using
      errcode = '42501',
      message = 'Household simulator access is not enabled for this account';
  end if;

  if char_length(clean_reason) < 10 or char_length(clean_reason) > 500 then
    raise exception using
      errcode = '22023',
      message = 'Enter a troubleshooting reason between 10 and 500 characters';
  end if;

  begin
    target_household_id := clean_code::uuid;
  exception
    when invalid_text_representation then
      insert into private.admin_support_audit_log (
        admin_user_id, support_code, reason, success
      ) values (
        current_admin_id,
        left(coalesce(nullif(clean_code, ''), '(empty)'), 100),
        clean_reason,
        false
      );

      return jsonb_build_object(
        'found', false,
        'message', 'No household matched that support code.'
      );
  end;

  select *
  into target_household
  from public.households h
  where h.id = target_household_id;

  if not found then
    insert into private.admin_support_audit_log (
      admin_user_id, support_code, reason, success
    ) values (
      current_admin_id,
      left(clean_code, 100),
      clean_reason,
      false
    );

    return jsonb_build_object(
      'found', false,
      'message', 'No household matched that support code.'
    );
  end if;

  insert into private.admin_support_audit_log (
    admin_user_id, household_id, support_code, reason, success
  ) values (
    current_admin_id,
    target_household_id,
    clean_code,
    clean_reason,
    true
  );

  select jsonb_build_object(
    'found', true,
    'generatedAt', now(),
    'household', jsonb_build_object(
      'id', target_household.id,
      'name', target_household.name,
      'createdAt', target_household.created_at,
      'claimedAt', target_household.claimed_at
    ),
    'parentAccessCount', (
      select count(*)
      from public.household_memberships hm
      where hm.household_id = target_household_id
    ),
    'familyMembers', coalesce((
      select jsonb_agg(to_jsonb(fm) - 'household_id' order by fm.display_order)
      from public.family_members fm
      where fm.household_id = target_household_id
    ), '[]'::jsonb),
    'chores', coalesce((
      select jsonb_agg(to_jsonb(c) - 'household_id' order by c.title)
      from public.chores c
      where c.household_id = target_household_id
    ), '[]'::jsonb),
    'choreAssignments', coalesce((
      select jsonb_agg(to_jsonb(ca) - 'household_id')
      from public.chore_assignments ca
      where ca.household_id = target_household_id
    ), '[]'::jsonb),
    'choreCompletions', coalesce((
      select jsonb_agg(to_jsonb(cc) - 'household_id' order by cc.completed_at desc)
      from public.chore_completions cc
      where cc.household_id = target_household_id
    ), '[]'::jsonb),
    'routines', coalesce((
      select jsonb_agg(to_jsonb(r) - 'household_id' order by r.title)
      from public.routines r
      where r.household_id = target_household_id
    ), '[]'::jsonb),
    'routineSteps', coalesce((
      select jsonb_agg(to_jsonb(rs) - 'household_id' order by rs.step_order)
      from public.routine_steps rs
      where rs.household_id = target_household_id
    ), '[]'::jsonb),
    'routineCompletions', coalesce((
      select jsonb_agg(to_jsonb(rsc) - 'household_id' order by rsc.completed_at desc)
      from public.routine_step_completions rsc
      where rsc.household_id = target_household_id
    ), '[]'::jsonb),
    'weeklyEvents', coalesce((
      select jsonb_agg(to_jsonb(we) - 'household_id' order by we.day_of_week, we.start_time)
      from public.weekly_events we
      where we.household_id = target_household_id
    ), '[]'::jsonb),
    'meals', coalesce((
      select jsonb_agg(to_jsonb(m) - 'household_id' order by m.title)
      from public.meals m
      where m.household_id = target_household_id
    ), '[]'::jsonb),
    'mealPlan', coalesce((
      select jsonb_agg(to_jsonb(mp) - 'household_id' order by mp.day_of_week)
      from public.meal_plan mp
      where mp.household_id = target_household_id
    ), '[]'::jsonb),
    'mealRatings', coalesce((
      select jsonb_agg(to_jsonb(mr) - 'household_id')
      from public.meal_ratings mr
      where mr.household_id = target_household_id
    ), '[]'::jsonb),
    'activities', coalesce((
      select jsonb_agg(to_jsonb(a) - 'household_id' order by a.title)
      from public.activities a
      where a.household_id = target_household_id
    ), '[]'::jsonb),
    'rewards', coalesce((
      select jsonb_agg(to_jsonb(rw) - 'household_id' order by rw.points_cost)
      from public.rewards rw
      where rw.household_id = target_household_id
    ), '[]'::jsonb),
    'rewardRequests', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', rr.id,
          'reward_id', rr.reward_id,
          'family_member_id', rr.family_member_id,
          'points_cost', rr.points_cost,
          'status', rr.status,
          'requested_at', rr.requested_at,
          'reviewed_at', rr.reviewed_at
        ) order by rr.requested_at desc
      )
      from public.reward_requests rr
      where rr.household_id = target_household_id
    ), '[]'::jsonb),
    'shoppingItems', coalesce((
      select jsonb_agg(to_jsonb(si) - 'household_id' order by si.created_at)
      from public.shopping_items si
      where si.household_id = target_household_id
    ), '[]'::jsonb)
  )
  into result;

  return result;
end
$$;

revoke all on function public.admin_household_snapshot(text, text)
from public, anon;
grant execute on function public.admin_household_snapshot(text, text)
to authenticated;

commit;
