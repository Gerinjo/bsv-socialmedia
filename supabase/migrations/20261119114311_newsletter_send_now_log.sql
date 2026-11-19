-- Adds explicit immediate sending and an append-only delivery history. Does not queue or send mail.
alter table public.editorial_newsletter_deliveries add column send_mode text not null default 'scheduled' check(send_mode in ('scheduled','immediate'));
create table public.editorial_newsletter_delivery_events (
 id uuid primary key default gen_random_uuid(),
 issue_id uuid not null references public.editorial_issues(id) on delete cascade,
 delivery_id uuid not null,
 issue_version integer not null,
 status text not null,
 send_mode text not null,
 recipient text not null check(recipient='jerome.ernsberger@gmail.com'),
 attempts integer not null,
 provider_id text,
 detail text,
 created_at timestamptz not null default clock_timestamp()
);
alter table public.editorial_newsletter_delivery_events enable row level security;
revoke all on public.editorial_newsletter_delivery_events from public,anon,authenticated;
grant select,insert on public.editorial_newsletter_delivery_events to service_role;
create index newsletter_delivery_events_issue on public.editorial_newsletter_delivery_events(issue_id,created_at desc);

create function private.newsletter_delivery_log() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.id,new.status,new.send_mode,new.attempts,new.provider_id,new.last_error) is not distinct from (old.id,old.status,old.send_mode,old.attempts,old.provider_id,old.last_error) then return new;end if;
 insert into public.editorial_newsletter_delivery_events(issue_id,delivery_id,issue_version,status,send_mode,recipient,attempts,provider_id,detail)
 values(new.issue_id,new.id,new.issue_version,new.status,new.send_mode,new.recipient,new.attempts,new.provider_id,new.last_error);
 return new;
end $$;
revoke all on function private.newsletter_delivery_log() from public,anon,authenticated;
grant execute on function private.newsletter_delivery_log() to service_role;
create trigger newsletter_delivery_log after insert or update on public.editorial_newsletter_deliveries for each row execute function private.newsletter_delivery_log();
-- Preserve a starting entry for any already existing delivery; never start one.
insert into public.editorial_newsletter_delivery_events(issue_id,delivery_id,issue_version,status,send_mode,recipient,attempts,provider_id,detail,created_at)
 select issue_id,id,issue_version,status,send_mode,recipient,attempts,provider_id,last_error,coalesce(sent_at,updated_at,approved_at) from public.editorial_newsletter_deliveries;

create or replace function public.newsletter_delivery_request(actor uuid,payload jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare act text:=payload->>'action'; i public.editorial_issues; job public.editorial_newsletter_deliveries; send_at timestamptz; mail jsonb;
begin
 if not exists(select 1 from public.social_admins where user_id=actor and is_active and not is_blocked and (role='admin' or 'editorial'=any(access_areas))) then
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
 if job.first_attempt_at is not null or job.status in ('processing','retry','sent','needs_review') or (job.status='scheduled' and act not in ('prepare_now','send_now')) then raise exception 'Für diese Ausgabe besteht bereits ein Versandauftrag.';end if;
 if i.previewed_version is distinct from i.version then raise exception 'Bitte zuerst die aktuelle E-Mail-Vorschau prüfen.';end if;
 if not exists(select 1 from public.editorial_articles where issue_id=i.id) and jsonb_array_length(coalesce(i.newsletter_selection->'articles','[]'::jsonb))=0 then
  raise exception 'Bitte zuerst Newsletter-Beiträge hinzufügen.';
 end if;
 if exists(select 1 from public.editorial_articles where issue_id=i.id and (status<>'ready' or btrim(body)='')) then raise exception 'Bitte alle Newsletter-Beiträge ausfüllen und freigeben.';end if;
 if act in ('prepare_now','send_now') then
  send_at:=clock_timestamp();
 else
  send_at:=(i.publishes_on+i.newsletter_send_time) at time zone 'Europe/Berlin';
  if send_at<=clock_timestamp() then raise exception 'Der Versandtermin liegt in der Vergangenheit. Bitte unter Planung & Termine einen zukünftigen Zeitpunkt wählen.';end if;
  if send_at at time zone 'Europe/Berlin'<>i.publishes_on+i.newsletter_send_time then raise exception 'Diese Uhrzeit existiert wegen der Zeitumstellung nicht. Bitte eine andere Uhrzeit wählen.';end if;
 end if;
 if act in ('prepare','prepare_now') then
  return jsonb_build_object('snapshot',case when job.status='scheduled' then null else private.newsletter_delivery_snapshot(i.id) end,
   'scheduledAt',send_at,'recipient','jerome.ernsberger@gmail.com','reuseDelivery',job.status='scheduled');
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
 mail:=payload->'email';
 if jsonb_typeof(mail) is distinct from 'object' or coalesce(mail->>'from','')='' or coalesce(mail->>'subject','')='' or coalesce(mail->>'html','')='' or coalesce(mail->>'text','')='' or octet_length(mail::text)>2097152
   or mail ?| array['to','cc','bcc','scheduled_at'] then raise exception 'Ungültige Versandfassung.';end if;
 insert into public.editorial_newsletter_deliveries(issue_id,issue_version,status,scheduled_at,approved_by,snapshot,email,send_mode)
 values(i.id,i.version,'scheduled',send_at,actor,private.newsletter_delivery_snapshot(i.id),mail,case when act='send_now' then 'immediate' else 'scheduled' end)
 on conflict(issue_id) do update set id=gen_random_uuid(),issue_version=excluded.issue_version,status='scheduled',scheduled_at=excluded.scheduled_at,
 send_mode=excluded.send_mode,approved_by=actor,approved_at=now(),snapshot=excluded.snapshot,email=excluded.email,last_error=null,updated_at=now()
 returning * into job;
 return jsonb_build_object('delivery',to_jsonb(job)-array['email','snapshot','lease_id']);
end $$;

create or replace function public.newsletter_delivery_worker(payload jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare act text:=payload->>'action'; job public.editorial_newsletter_deliveries; i public.editorial_issues;
begin
 if act='claim' then
  -- Lock issues before jobs, matching editors and approval transactions.
  select issue.* into i from public.editorial_issues issue
  where exists(select 1 from public.editorial_newsletter_deliveries d where d.issue_id=issue.id and (payload->>'id' is null or d.id=(payload->>'id')::uuid) and
   ((d.status in ('scheduled','retry') and d.scheduled_at<=now() and coalesce(d.next_attempt_at,d.scheduled_at)<=now()) or (d.status='processing' and d.leased_until<now())))
  order by issue.publishes_on,issue.id for update skip locked limit 1;
  if not found then return null;end if;
  select * into strict job from public.editorial_newsletter_deliveries where issue_id=i.id for update;
  if job.first_attempt_at is not null and job.first_attempt_at<=now()-interval '23 hours' then
   update public.editorial_newsletter_deliveries set status='needs_review',last_error='Versandstatus unklar. Vor erneutem Versand in Resend prüfen.',updated_at=now() where id=job.id;return null;
  end if;
  if job.first_attempt_at is null and (i.version<>job.issue_version or not exists(select 1 from public.social_admins where user_id=job.approved_by and is_active and not is_blocked and (role='admin' or 'editorial'=any(access_areas)))) then
   update public.editorial_newsletter_deliveries set status='cancelled',last_error='Ausgabe oder Berechtigung geändert. Erneute Freigabe erforderlich.',updated_at=now() where id=job.id;return null;
  end if;
  update public.editorial_newsletter_deliveries set status='processing',lease_id=gen_random_uuid(),leased_until=now()+interval '2 minutes',
   first_attempt_at=coalesce(first_attempt_at,now()),attempts=attempts+1,updated_at=now() where id=job.id returning * into job;
  -- Publish the exact approved reading edition before handing its links to Resend.
  insert into public.editorial_publications(issue_id,issue_version,snapshot,published_by)
   values(i.id,job.issue_version,job.snapshot||jsonb_build_object('published_at',now()),job.approved_by) on conflict(issue_id,issue_version) do nothing;
  return to_jsonb(job);
 end if;
 if act not in ('sent','failed') or act is null then raise exception 'Unbekannte Versandaktion.';end if;
 select * into strict i from public.editorial_issues where id=(select issue_id from public.editorial_newsletter_deliveries where id=(payload->>'id')::uuid) for update;
 select * into job from public.editorial_newsletter_deliveries where id=(payload->>'id')::uuid and lease_id=(payload->>'leaseId')::uuid and status='processing' for update;
 if not found then raise exception 'Veralteter Versandauftrag.';end if;
 if act='sent' then
  if coalesce(payload->>'providerId','')='' then raise exception 'Resend-Bestätigung fehlt.';end if;
  update public.editorial_newsletter_deliveries set status='sent',sent_at=now(),provider_id=payload->>'providerId',last_error=null,lease_id=null,leased_until=null,updated_at=now() where id=job.id;
  update public.editorial_issues set published_version=job.issue_version,published_at=now() where id=i.id;
 else
  update public.editorial_newsletter_deliveries set status=case when attempts>=8 then 'needs_review' else 'retry' end,
   next_attempt_at=now()+interval '5 minutes',last_error='Übergabe an Resend fehlgeschlagen. Versandstatus wird erneut geprüft.',lease_id=null,leased_until=null,updated_at=now() where id=job.id;
 end if;
 return jsonb_build_object('ok',true);
end $$;
