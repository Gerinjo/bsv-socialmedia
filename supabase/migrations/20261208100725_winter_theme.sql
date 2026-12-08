-- Add the winter motif while preserving the saved theme, palette and permissions.
alter table public.social_brand_settings drop constraint social_brand_settings_theme_key_check;
alter table public.social_brand_settings add constraint social_brand_settings_theme_key_check
  check (theme_key in ('football','christmas','easter','summer','girls_day','winter'));

-- Extend only the theme validation in the existing service-only write function.
do $migration$
declare definition text;
begin
  definition := pg_get_functiondef('public.suite_brand_request(uuid,jsonb)'::regprocedure);
  if strpos(definition, $$'football','christmas','easter','summer','girls_day'$$) = 0 then
    raise exception 'Expected BSV theme validation was not found';
  end if;
  execute replace(definition, $$'football','christmas','easter','summer','girls_day'$$, $$'football','christmas','easter','summer','girls_day','winter'$$);
end
$migration$;
