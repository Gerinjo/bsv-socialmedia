-- Never promote an existing test approval to a subscriber delivery. Keep its
-- log and allow an operator to preserve the entire test record on reopening.
create table private.newsletter_test_archive (
 id uuid primary key,
 issue_id uuid not null references public.editorial_issues(id) on delete cascade,
 delivery jsonb not null check (delivery->>'audience'='test' and delivery->>'status'='sent'),
 archived_at timestamptz not null default now()
);
revoke all on private.newsletter_test_archive from public,anon,authenticated,service_role;

create function private.newsletter_additional_editors() returns text[]
language sql immutable security invoker set search_path='' as $$
 select array['Ole.Schmal@bsvnordstern.de','socialmedia@bsvnordstern.de','Julian.Kemmer@bsvnordstern.de']::text[]
$$;
revoke all on function private.newsletter_additional_editors() from public,anon,authenticated;
grant execute on function private.newsletter_additional_editors() to service_role;

alter table public.editorial_newsletter_deliveries
 drop constraint editorial_newsletter_deliveries_additional_recipients_check,
 add column audience text not null default 'test',
 add column broadcast_id uuid unique,
 add column editorial_copies text[],
 add column subscriber_count integer,
 add constraint newsletter_delivery_audience check (
   (audience='test' and (additional_recipients='{}' or additional_recipients=private.newsletter_additional_test_recipients()
    or additional_recipients=array['Ole.Schmal@bsvnordstern.de','David.Mohr@bsvnordstern.de','Julian.Kemmer@bsvnordstern.de']::text[]))
   or (audience='subscribers' and additional_recipients=private.newsletter_additional_editors())
 ),
 add constraint newsletter_broadcast_recipients check (
   (broadcast_id is null and editorial_copies is null and subscriber_count is null)
   or (audience='subscribers' and broadcast_id is not null and editorial_copies is not null
     and editorial_copies <@ (recipient || additional_recipients) and subscriber_count is not null and subscriber_count>0)
 );

alter table public.editorial_newsletter_delivery_events
 add column audience text not null default 'test' check(audience in ('test','subscribers')),
 add column subscriber_count integer,
 drop constraint editorial_newsletter_delivery_event_additional_recipients_check,
 add constraint newsletter_event_recipients check (
   (audience='test' and (additional_recipients='{}' or additional_recipients=private.newsletter_additional_test_recipients()
    or additional_recipients=array['Ole.Schmal@bsvnordstern.de','David.Mohr@bsvnordstern.de','Julian.Kemmer@bsvnordstern.de']::text[]))
   or (audience='subscribers' and additional_recipients=private.newsletter_additional_editors())
 );


CREATE OR REPLACE FUNCTION private.newsletter_delivery_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if tg_op='UPDATE' and (new.id,new.status,new.send_mode,new.attempts,new.provider_id,new.last_error) is not distinct from (old.id,old.status,old.send_mode,old.attempts,old.provider_id,old.last_error) then return new;end if;
 insert into public.editorial_newsletter_delivery_events(issue_id,delivery_id,issue_version,status,send_mode,recipient,additional_recipients,attempts,provider_id,detail,audience,subscriber_count)
 values(new.issue_id,new.id,new.issue_version,new.status,new.send_mode,new.recipient,new.additional_recipients,new.attempts,new.provider_id,new.last_error,new.audience,new.subscriber_count);
 return new;
end $function$
;

update public.editorial_newsletter_deliveries set status='cancelled',last_error='Testbetrieb beendet. Erneute Freigabe erforderlich.',updated_at=now()
where audience='test' and status='scheduled' and first_attempt_at is null;

CREATE OR REPLACE FUNCTION public.newsletter_delivery_request(actor uuid, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare act text:=payload->>'action'; i public.editorial_issues; job public.editorial_newsletter_deliveries; send_at timestamptz; mail jsonb;
begin
 if not exists(select 1 from public.social_admins where user_id=actor and is_active and not is_blocked and (role='admin' or 'editorial'=any(access_areas) or 'newsletter'=any(access_areas))) then
  raise exception 'Keine Berechtigung für die Redaktion.';
 end if;
 select * into strict i from public.editorial_issues where id=(payload->>'issueId')::uuid for update;
 if i.kind<>'newsletter' then raise exception 'Diese Aktion ist nur für Newsletter verfügbar.';end if;
 if i.version is distinct from (payload->>'version')::integer then raise exception 'Die Ausgabe wurde geändert. Bitte neu laden.';end if;
 select * into job from public.editorial_newsletter_deliveries where issue_id=i.id for update;
 if act='status' then return jsonb_build_object('delivery',case when job.id is null then null else to_jsonb(job)-array['email','snapshot','lease_id'] end);end if;
 if act='cancel' then
  if job.status is distinct from 'scheduled' or job.first_attempt_at is not null then raise exception 'Dieser Versand kann nicht mehr zurückgenommen werden.';end if;
  update public.editorial_newsletter_deliveries set status='cancelled',last_error='Freigabe zurückgenommen.',updated_at=now() where id=job.id returning * into job;
  return jsonb_build_object('delivery',to_jsonb(job)-array['email','snapshot','lease_id']);
 end if;
 if act not in ('prepare','approve','prepare_now','send_now') or act is null then raise exception 'Unbekannte Newsletter-Aktion.';end if;
 if payload->>'audience' is distinct from 'subscribers' or (job.status='scheduled' and job.audience<>'subscribers') then
  raise exception 'Bitte die Suite neu laden und den Abonnentenversand prüfen.';
 end if;
 if job.first_attempt_at is not null or job.status in ('processing','retry','sent','needs_review') or (job.status='scheduled' and act not in ('prepare_now','send_now')) then raise exception 'Für diese Ausgabe besteht bereits ein Versandauftrag.';end if;
 if i.previewed_version is distinct from i.version then raise exception 'Bitte zuerst die aktuelle E-Mail-Vorschau prüfen.';end if;
 if not exists(select 1 from public.editorial_articles a where a.issue_id=i.id
    and private.newsletter_article_visible(i.newsletter_settings,'own:'||a.id::text,a.kind))
   and not exists(select 1 from jsonb_array_elements(coalesce(i.newsletter_selection->'articles','[]'::jsonb)) a(value)
    where private.newsletter_article_visible(i.newsletter_settings,'stadium:'||(a.value->>'id'),a.value->>'kind')) then
  raise exception 'Bitte mindestens einen sichtbaren Newsletter-Beitrag aufnehmen.';
 end if;
 if exists(select 1 from public.editorial_articles a where a.issue_id=i.id
    and private.newsletter_article_visible(i.newsletter_settings,'own:'||a.id::text,a.kind)
    and (a.status<>'ready' or btrim(a.body)='')) then
  raise exception 'Bitte die sichtbaren Newsletter-Beiträge ausfüllen und freigeben.';
 end if;
 if act in ('prepare_now','send_now') then
  send_at:=clock_timestamp();
 else
  send_at:=(i.publishes_on+i.newsletter_send_time) at time zone 'Europe/Berlin';
  if send_at at time zone 'Europe/Berlin'<>i.publishes_on+i.newsletter_send_time then raise exception 'Diese Uhrzeit existiert wegen der Zeitumstellung nicht. Bitte eine andere Uhrzeit wählen.';end if;
  if send_at<=clock_timestamp() then
   -- The first request returns only the server time. There is no queued job
   -- while the browser shows the countdown, even if the browser disappears.
   if act='prepare' and payload->>'countdownStartedAt' is null then
    return jsonb_build_object('countdownStartedAt',clock_timestamp());
   end if;
   if payload->>'countdownStartedAt' is null or (payload->>'countdownStartedAt')::timestamptz < send_at
      or clock_timestamp()-(payload->>'countdownStartedAt')::timestamptz not between interval '15 seconds' and interval '2 minutes' then
    raise exception 'Bitte die Freigabe erneut öffnen und den Countdown abwarten.';
   end if;
   send_at:=clock_timestamp();
  elsif payload->>'countdownStartedAt' is not null then
   raise exception 'Der Versandtermin liegt noch in der Zukunft.';
  end if;
 end if;
 if act in ('prepare','prepare_now') then
  return jsonb_build_object('snapshot',case when job.status='scheduled' then null else private.newsletter_delivery_snapshot(i.id) end,
   'scheduledAt',send_at,'recipient','jerome.ernsberger@gmail.com','additional_recipients',case when job.status='scheduled' then job.additional_recipients else private.newsletter_additional_editors() end,'reuseDelivery',job.status='scheduled');
 end if;
 if act='send_now' then
  if payload->>'confirmation' is distinct from 'VERSENDEN' then raise exception 'Bitte zur Bestätigung exakt VERSENDEN eingeben.';end if;
 else
  if payload->>'confirmation' is distinct from 'FREIGABE' then raise exception 'Bitte zur Bestätigung exakt FREIGABE eingeben.';end if;
 end if;
 if act='send_now' and job.status='scheduled' then
  if job.issue_version<>i.version then raise exception 'Die Ausgabe wurde geändert. Bitte erneut prüfen und freigeben.';end if;
  -- Keep the same frozen email, publication and idempotency key as its scheduled job.
  update public.editorial_newsletter_deliveries set scheduled_at=send_at,send_mode='immediate',approved_by=actor,approved_at=now(),updated_at=now()
   where id=job.id returning * into job;
  return jsonb_build_object('delivery',to_jsonb(job)-array['email','snapshot','lease_id']);
 end if;

 if payload->'expectedAdditionalRecipients' is distinct from to_jsonb(private.newsletter_additional_editors()) then
  raise exception 'Die Redaktionsadressen haben sich geändert. Bitte neu laden.';
 end if;
 mail:=payload->'email';
 if jsonb_typeof(mail) is distinct from 'object' or coalesce(mail->>'from','')='' or coalesce(mail->>'subject','')='' or coalesce(mail->>'html','')='' or coalesce(mail->>'text','')='' or octet_length(mail::text)>2097152
   or strpos(mail->>'html','{{{RESEND_UNSUBSCRIBE_URL}}}')=0 or strpos(mail->>'text','{{{RESEND_UNSUBSCRIBE_URL}}}')=0
   or mail ?| array['to','cc','bcc','scheduled_at'] then raise exception 'Ungültige Versandfassung.';end if;
 insert into public.editorial_newsletter_deliveries(issue_id,issue_version,status,scheduled_at,approved_by,snapshot,email,additional_recipients,send_mode,audience)
 values(i.id,i.version,'scheduled',send_at,actor,private.newsletter_delivery_snapshot(i.id),mail,private.newsletter_additional_editors(),case when act='send_now' then 'immediate' else 'scheduled' end,'subscribers')
 on conflict(issue_id) do update set id=gen_random_uuid(),audience=excluded.audience,issue_version=excluded.issue_version,status='scheduled',scheduled_at=excluded.scheduled_at,
 additional_recipients=excluded.additional_recipients,send_mode=excluded.send_mode,approved_by=actor,approved_at=now(),snapshot=excluded.snapshot,email=excluded.email,last_error=null,updated_at=now()
 returning * into job;
 return jsonb_build_object('delivery',to_jsonb(job)-array['email','snapshot','lease_id']);
end $function$
;

CREATE OR REPLACE FUNCTION public.newsletter_delivery_worker(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare act text:=payload->>'action'; job public.editorial_newsletter_deliveries; i public.editorial_issues;
begin
 if act='claim' then
  if payload->>'audience' is distinct from 'subscribers' then return null;end if;
  -- Lock issues before jobs, matching editors and approval transactions.
  select issue.* into i from public.editorial_issues issue
  where exists(select 1 from public.editorial_newsletter_deliveries d where d.issue_id=issue.id and d.audience='subscribers' and (payload->>'id' is null or d.id=(payload->>'id')::uuid) and
   ((d.status in ('scheduled','retry') and d.scheduled_at<=now() and coalesce(d.next_attempt_at,d.scheduled_at)<=now()) or (d.status='processing' and d.leased_until<now())))
  order by issue.publishes_on,issue.id for update skip locked limit 1;
  if not found then return null;end if;
  select * into strict job from public.editorial_newsletter_deliveries where issue_id=i.id for update;
  if job.first_attempt_at is not null and job.first_attempt_at<=now()-interval '23 hours' then
   update public.editorial_newsletter_deliveries set status='needs_review',last_error='Versandstatus unklar. Vor erneutem Versand in Resend prüfen.',updated_at=now() where id=job.id;return null;
  end if;
  if job.first_attempt_at is null and (i.version<>job.issue_version or not exists(select 1 from public.social_admins where user_id=job.approved_by and is_active and not is_blocked and (role='admin' or 'editorial'=any(access_areas) or 'newsletter'=any(access_areas)))) then
   update public.editorial_newsletter_deliveries set status='cancelled',last_error='Ausgabe oder Berechtigung geändert. Erneute Freigabe erforderlich.',updated_at=now() where id=job.id;return null;
  end if;
  update public.editorial_newsletter_deliveries set status='processing',lease_id=gen_random_uuid(),leased_until=now()+interval '2 minutes',
   first_attempt_at=coalesce(first_attempt_at,now()),attempts=attempts+1,updated_at=now() where id=job.id returning * into job;
  -- Publish the exact approved reading edition before handing its links to Resend.
  insert into public.editorial_publications(issue_id,issue_version,snapshot,published_by)
   values(i.id,job.issue_version,job.snapshot||jsonb_build_object('published_at',now()),job.approved_by) on conflict(issue_id,issue_version) do nothing;
  return to_jsonb(job);
 end if;
 if act not in ('sent','failed','pin_broadcast') or act is null then raise exception 'Unbekannte Versandaktion.';end if;
 select * into strict i from public.editorial_issues where id=(select issue_id from public.editorial_newsletter_deliveries where id=(payload->>'id')::uuid) for update;
 select * into job from public.editorial_newsletter_deliveries where id=(payload->>'id')::uuid and lease_id=(payload->>'leaseId')::uuid and status='processing' for update;
 if not found then raise exception 'Veralteter Versandauftrag.';end if;
 if job.audience<>'subscribers' then raise exception 'Kein Abonnentenversand.';end if;
 if act='pin_broadcast' then
  -- Commit the draft ID and copy recipients under the current lease BEFORE
  -- the first send. A retry must reuse both even if membership changes.
  if job.broadcast_id is not null or payload->>'broadcastId' is null then raise exception 'Ungültige Broadcast-ID.';end if;
  update public.editorial_newsletter_deliveries
    set broadcast_id=(payload->>'broadcastId')::uuid,subscriber_count=(payload->>'subscriberCount')::integer,
        editorial_copies=array(select jsonb_array_elements_text(payload->'copies')),updated_at=now()
    where id=job.id;
  return jsonb_build_object('ok',true);
 end if;
 if act='sent' then
  if job.broadcast_id is null or split_part(payload->>'providerId',',',1) is distinct from job.broadcast_id::text then
   raise exception 'Falsche Broadcast-ID.';
  end if;
  if coalesce(payload->>'providerId','')='' then raise exception 'Resend-Bestätigung fehlt.';end if;
  update public.editorial_newsletter_deliveries set status='sent',sent_at=now(),provider_id=payload->>'providerId',last_error=null,lease_id=null,leased_until=null,updated_at=now() where id=job.id;
  update public.editorial_issues set published_version=job.issue_version,published_at=now() where id=i.id;
 else
  update public.editorial_newsletter_deliveries set status=case when attempts>=8 then 'needs_review' else 'retry' end,
   next_attempt_at=now()+interval '5 minutes',last_error='Übergabe an Resend fehlgeschlagen. Versandstatus wird erneut geprüft.',lease_id=null,leased_until=null,updated_at=now() where id=job.id;
 end if;
 return jsonb_build_object('ok',true);
end $function$
;
