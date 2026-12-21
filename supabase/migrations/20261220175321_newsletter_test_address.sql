-- Preserve the exact old recipients on completed jobs and their append-only
-- events. A fresh approval must use the corrected list, even after cancellation.
alter table public.editorial_newsletter_deliveries
 drop constraint editorial_newsletter_deliveries_additional_recipients_check;
alter table public.editorial_newsletter_delivery_events
 drop constraint editorial_newsletter_delivery_event_additional_recipients_check;

create or replace function private.newsletter_additional_test_recipients() returns text[]
language sql immutable security invoker set search_path='' as $$
 select array['Ole.Schmal@bsvnordstern.de','david-mohr240297@web.de','Julian.Kemmer@bsvnordstern.de']::text[]
$$;

alter table public.editorial_newsletter_deliveries
 add constraint editorial_newsletter_deliveries_additional_recipients_check check (
   additional_recipients='{}' or additional_recipients=private.newsletter_additional_test_recipients()
   or (status in ('sent','cancelled','needs_review') and
       additional_recipients=array['Ole.Schmal@bsvnordstern.de','David.Mohr@bsvnordstern.de','Julian.Kemmer@bsvnordstern.de']::text[])
 );
alter table public.editorial_newsletter_delivery_events
 add constraint editorial_newsletter_delivery_event_additional_recipients_check check (
   additional_recipients='{}' or additional_recipients=private.newsletter_additional_test_recipients()
   or additional_recipients=array['Ole.Schmal@bsvnordstern.de','David.Mohr@bsvnordstern.de','Julian.Kemmer@bsvnordstern.de']::text[]
 );
