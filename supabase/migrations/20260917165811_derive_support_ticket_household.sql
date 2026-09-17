begin;

create or replace function public.submit_support_ticket_v2(
  contact_email text,
  ticket_category text,
  ticket_message text,
  ticket_source text,
  target_household_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  resolved_household_id uuid;
  clean_email text := lower(btrim(coalesce(contact_email, '')));
  clean_category text := lower(btrim(coalesce(ticket_category, '')));
  clean_message text := btrim(coalesce(ticket_message, ''));
  clean_source text := lower(btrim(coalesce(ticket_source, '')));
  new_ticket_id uuid := gen_random_uuid();
  new_ticket_number text;
  recent_ticket_count integer;
begin
  if char_length(clean_email) > 320
    or clean_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception using
      errcode = '22023',
      message = 'Enter a valid email address';
  end if;

  if clean_category not in (
    'sign_in', 'account', 'billing', 'technical', 'suggestion', 'other'
  ) then
    raise exception using
      errcode = '22023',
      message = 'Choose a valid support category';
  end if;

  if clean_source not in ('parent_zone', 'sign_in') then
    raise exception using
      errcode = '22023',
      message = 'Choose a valid support source';
  end if;

  if char_length(clean_message) not between 10 and 4000 then
    raise exception using
      errcode = '22023',
      message = 'Support messages must be between 10 and 4000 characters';
  end if;

  if current_user_id is null then
    if target_household_id is not null or clean_source <> 'sign_in' then
      raise exception using
        errcode = '42501',
        message = 'Sign in before sending a household support request';
    end if;

    select count(*)
    into recent_ticket_count
    from private.support_tickets st
    where lower(st.contact_email) = clean_email
      and st.created_at > now() - interval '1 hour';
  else
    -- Household identity is security-sensitive tenancy data. Always derive it
    -- from the authenticated user's membership and never trust a browser value.
    select hm.household_id
    into resolved_household_id
    from public.household_memberships hm
    where hm.user_id = current_user_id
    limit 1;

    if clean_source = 'parent_zone' and resolved_household_id is null then
      raise exception using
        errcode = '42501',
        message = 'Your account is not connected to a household';
    end if;

    select count(*)
    into recent_ticket_count
    from private.support_tickets st
    where st.submitted_by = current_user_id
      and st.created_at > now() - interval '1 hour';
  end if;

  if recent_ticket_count >= 5 then
    raise exception using
      errcode = 'P0001',
      message = 'Too many support requests. Please wait and try again.';
  end if;

  new_ticket_number := 'FH-' || upper(
    substr(replace(new_ticket_id::text, '-', ''), 1, 12)
  );

  insert into private.support_tickets (
    id,
    ticket_number,
    household_id,
    submitted_by,
    contact_email,
    category,
    source,
    message
  )
  values (
    new_ticket_id,
    new_ticket_number,
    resolved_household_id,
    current_user_id,
    clean_email,
    clean_category,
    clean_source,
    clean_message
  );

  return jsonb_build_object(
    'ticketNumber', new_ticket_number,
    'householdId', resolved_household_id
  );
end
$$;

revoke all on function public.submit_support_ticket_v2(
  text,
  text,
  text,
  text,
  uuid
) from public, anon, authenticated;

grant execute on function public.submit_support_ticket_v2(
  text,
  text,
  text,
  text,
  uuid
) to anon, authenticated;

-- Keep the original RPC compatible for any in-flight or older app build, but
-- route all writes through the new server-derived household lookup.
create or replace function public.submit_support_ticket(
  contact_email text,
  ticket_category text,
  ticket_message text,
  ticket_source text,
  target_household_id uuid default null
)
returns text
language sql
security definer
set search_path = ''
as $$
  select public.submit_support_ticket_v2(
    contact_email,
    ticket_category,
    ticket_message,
    ticket_source,
    target_household_id
  ) ->> 'ticketNumber'
$$;

revoke all on function public.submit_support_ticket(
  text,
  text,
  text,
  text,
  uuid
) from public, anon, authenticated;

grant execute on function public.submit_support_ticket(
  text,
  text,
  text,
  text,
  uuid
) to anon, authenticated;

commit;
