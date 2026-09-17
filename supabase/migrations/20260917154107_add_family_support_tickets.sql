begin;

create table private.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  household_id uuid references public.households(id) on delete set null,
  submitted_by uuid references auth.users(id) on delete set null,
  contact_email text not null,
  category text not null check (
    category in ('sign_in', 'account', 'billing', 'technical', 'suggestion', 'other')
  ),
  source text not null check (source in ('parent_zone', 'sign_in')),
  message text not null check (char_length(message) between 10 and 4000),
  status text not null default 'open' check (
    status in ('open', 'in_progress', 'resolved', 'closed')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index support_tickets_household_created_idx
  on private.support_tickets(household_id, created_at desc)
  where household_id is not null;

create index support_tickets_submitter_created_idx
  on private.support_tickets(submitted_by, created_at desc)
  where submitted_by is not null;

create index support_tickets_email_created_idx
  on private.support_tickets(lower(contact_email), created_at desc);

alter table private.support_tickets enable row level security;

revoke all on table private.support_tickets from public, anon, authenticated;

create or replace function public.submit_support_ticket(
  contact_email text,
  ticket_category text,
  ticket_message text,
  ticket_source text,
  target_household_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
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
    if target_household_id is not null
      and not exists (
        select 1
        from public.household_memberships hm
        where hm.household_id = target_household_id
          and hm.user_id = current_user_id
      ) then
      raise exception using
        errcode = '42501',
        message = 'You do not have access to that household';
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
    target_household_id,
    current_user_id,
    clean_email,
    clean_category,
    clean_source,
    clean_message
  );

  return new_ticket_number;
end
$$;

revoke all on function public.submit_support_ticket(
  text,
  text,
  text,
  text,
  uuid
) from public;

grant execute on function public.submit_support_ticket(
  text,
  text,
  text,
  text,
  uuid
) to anon, authenticated;

commit;
