begin;

create table public.calendar_appointments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  event_date date not null check (event_date between date '0001-01-01' and date '9999-12-31'),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  start_time time check (start_time < time '24:00'),
  end_time time check (end_time < time '24:00'),
  location text check (char_length(location) <= 255),
  notes text check (char_length(notes) <= 2000),
  check (end_time is null or (start_time is not null and end_time > start_time))
);

create index calendar_appointments_household_date_idx on public.calendar_appointments (household_id, event_date);
alter table public.calendar_appointments enable row level security;
revoke all on public.calendar_appointments from public, anon, authenticated;
grant select, insert, update, delete on public.calendar_appointments to authenticated;
grant select on public.calendar_appointments to service_role;

create policy "Household members read dated appointments" on public.calendar_appointments
  for select to authenticated using (private.is_household_member(household_id));
create policy "Unlocked parents add dated appointments" on public.calendar_appointments
  for insert to authenticated with check (private.is_parent_unlocked(household_id));
create policy "Unlocked parents edit dated appointments" on public.calendar_appointments
  for update to authenticated using (private.is_parent_unlocked(household_id))
  with check (private.is_parent_unlocked(household_id));
create policy "Unlocked parents remove dated appointments" on public.calendar_appointments
  for delete to authenticated using (private.is_parent_unlocked(household_id));

commit;
