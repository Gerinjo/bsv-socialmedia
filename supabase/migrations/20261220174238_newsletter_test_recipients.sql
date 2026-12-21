-- Freeze the audience with the approval. Existing deliveries and log entries
-- retain the single recipient they were originally approved for.
create function private.newsletter_additional_test_recipients() returns text[]
language sql immutable security invoker set search_path='' as $$
 select array['Ole.Schmal@bsvnordstern.de','David.Mohr@bsvnordstern.de','Julian.Kemmer@bsvnordstern.de']::text[]
$$;
revoke all on function private.newsletter_additional_test_recipients() from public, anon, authenticated;
grant execute on function private.newsletter_additional_test_recipients() to service_role;

alter table public.editorial_newsletter_deliveries
 add column additional_recipients text[] not null default '{}'
 check(additional_recipients='{}' or additional_recipients=private.newsletter_additional_test_recipients());
alter table public.editorial_newsletter_delivery_events
 add column additional_recipients text[] not null default '{}'
 check(additional_recipients='{}' or additional_recipients=private.newsletter_additional_test_recipients());

create or replace function private.newsletter_delivery_log() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.id,new.status,new.send_mode,new.attempts,new.provider_id,new.last_error) is not distinct from (old.id,old.status,old.send_mode,old.attempts,old.provider_id,old.last_error) then return new;end if;
 insert into public.editorial_newsletter_delivery_events(issue_id,delivery_id,issue_version,status,send_mode,recipient,additional_recipients,attempts,provider_id,detail)
 values(new.issue_id,new.id,new.issue_version,new.status,new.send_mode,new.recipient,new.additional_recipients,new.attempts,new.provider_id,new.last_error);
 return new;
end $$;

-- Keep the existing approval transaction, checks, and lock order. When moving a
-- scheduled edition forward, preserve its original recipients and idempotency key.
do $$
declare
 definition text:=pg_get_functiondef('public.newsletter_delivery_request(uuid,jsonb)'::regprocedure);
begin
 if position('''reuseDelivery'',job.status=''scheduled''' in definition)=0
   or position('approved_by,snapshot,email,send_mode)' in definition)=0
   or position('private.newsletter_delivery_snapshot(i.id),mail,case' in definition)=0
   or position('mail:=payload->''email'';' in definition)=0
   or position('send_mode=excluded.send_mode,' in definition)=0 then
   raise exception 'Unexpected newsletter approval function';
 end if;
 definition:=replace(definition,$old$'reuseDelivery',job.status='scheduled'$old$,
   $new$'additional_recipients',case when job.status='scheduled' then job.additional_recipients else private.newsletter_additional_test_recipients() end,'reuseDelivery',job.status='scheduled'$new$);
 definition:=replace(definition,'approved_by,snapshot,email,send_mode)','approved_by,snapshot,email,additional_recipients,send_mode)');
 definition:=replace(definition,'private.newsletter_delivery_snapshot(i.id),mail,case',
   'private.newsletter_delivery_snapshot(i.id),mail,private.newsletter_additional_test_recipients(),case');
 definition:=replace(definition,'send_mode=excluded.send_mode,','additional_recipients=excluded.additional_recipients,send_mode=excluded.send_mode,');
 -- Older clients must not silently approve a larger group than they saw.
 definition:=replace(definition,$old$mail:=payload->'email';$old$,$new$
 if payload->'expectedAdditionalRecipients' is distinct from to_jsonb(private.newsletter_additional_test_recipients()) then
  raise exception 'Die Testempfänger haben sich geändert. Bitte neu laden.';
 end if;
 mail:=payload->'email';$new$);
 execute definition;
end $$;
