-- A completed send may be removed from the newsletter archive. Keep the
-- existing locks for in-flight/uncertain sends and for any other attempted job.
-- No editions are deleted and no delivery is queued by this migration.
create or replace function private.newsletter_delivery_issue_guard()
returns trigger language plpgsql security invoker set search_path='' as $$
declare job public.editorial_newsletter_deliveries;
begin
 if tg_op='UPDATE' and new.version=old.version then return new;end if;
 select * into job from public.editorial_newsletter_deliveries where issue_id=old.id for update;
 if job.status in ('processing','retry','needs_review')
   or (tg_op='DELETE' and job.first_attempt_at is not null and job.status<>'sent') then
  raise exception 'Der Versand wurde bereits gestartet. Bitte zuerst den Versandstatus prüfen.';
 end if;
 if tg_op='DELETE' then delete from public.editorial_newsletter_deliveries where issue_id=old.id;return old;end if;
 update public.editorial_newsletter_deliveries set status='cancelled',last_error='Ausgabe geändert. Vorschau und Freigabe erneut erforderlich.',updated_at=now()
 where issue_id=old.id and status='scheduled';
 return new;
end $$;

revoke all on function private.newsletter_delivery_issue_guard() from public,anon,authenticated;
grant execute on function private.newsletter_delivery_issue_guard() to service_role;
