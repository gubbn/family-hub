alter table public.calendar_imports
  add column display_name text check (char_length(btrim(display_name)) between 1 and 60);
