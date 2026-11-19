-- Supabase default privileges include UPDATE/DELETE for service_role on new public tables.
-- Keep newsletter history append-only even when those defaults are enabled.
revoke all on public.editorial_newsletter_delivery_events from service_role;
grant select,insert on public.editorial_newsletter_delivery_events to service_role;
