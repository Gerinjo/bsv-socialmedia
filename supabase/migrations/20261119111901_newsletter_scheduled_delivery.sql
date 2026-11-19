-- No existing edition is approved or queued by this migration.
alter table public.editorial_issues add column newsletter_send_time time not null default '18:00';

-- Keep the existing issue/template transaction, adding the newsletter clock time.
do $$
declare definition text:=pg_get_functiondef('public.create_editorial_issue(jsonb,jsonb,uuid)'::regprocedure);
begin
 if position('publishes_on,created_by)' in definition)=0 then raise exception 'Unexpected issue creation function';end if;
 definition:=replace(definition,'publishes_on,created_by)','publishes_on,created_by,newsletter_send_time)');
 definition:=replace(definition,$old$(issue->>'publishes_on')::date,actor)$old$,$new$(issue->>'publishes_on')::date,actor,coalesce(nullif(issue->>'newsletter_send_time','')::time,'18:00'::time))$new$);
 execute definition;
end $$;

create table public.editorial_newsletter_deliveries (
 id uuid primary key default gen_random_uuid(),
 issue_id uuid not null unique references public.editorial_issues(id) on delete restrict,
 issue_version integer not null,
 status text not null check(status in ('scheduled','processing','retry','sent','cancelled','needs_review')),
 scheduled_at timestamptz not null,
 recipient text not null default 'jerome.ernsberger@gmail.com' check(recipient='jerome.ernsberger@gmail.com'),
 approved_by uuid not null references auth.users(id),
 approved_at timestamptz not null default now(),
 snapshot jsonb not null,
 email jsonb not null check(jsonb_typeof(email)='object'),
 lease_id uuid,
 leased_until timestamptz,
 first_attempt_at timestamptz,
 next_attempt_at timestamptz,
 attempts integer not null default 0,
 sent_at timestamptz,
 provider_id text,
 last_error text,
 updated_at timestamptz not null default now()
);
alter table public.editorial_newsletter_deliveries enable row level security;
revoke all on public.editorial_newsletter_deliveries from public,anon,authenticated;
grant select,insert,update,delete on public.editorial_newsletter_deliveries to service_role;
create index editorial_newsletter_due on public.editorial_newsletter_deliveries(scheduled_at)
 where status in ('scheduled','retry','processing');

create function private.newsletter_delivery_snapshot(target uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare frozen jsonb:=private.editorial_snapshot(target); selection jsonb; imported jsonb;
begin
 selection:=frozen->'newsletter_selection';
 if jsonb_array_length(coalesce(selection->'articles','[]'::jsonb))>0 then
  select jsonb_agg(a.value||jsonb_build_object('body',coalesce(full_article.value->>'body',a.value->>'excerpt')) order by a.ordinality) into imported
  from jsonb_array_elements(selection->'articles') with ordinality a(value,ordinality)
  left join public.editorial_publications p on p.issue_id=(selection->>'issue_id')::uuid and p.issue_version=(selection->>'issue_version')::integer
  left join lateral (select value from jsonb_array_elements(p.snapshot->'articles') where value->>'id'=a.value->>'id') full_article on true;
  frozen:=jsonb_set(frozen,'{newsletter_selection,articles}',imported);
 end if;
 return frozen;
end $$;

-- The public API supplies only the authenticated actor, never browser claims.
create function public.newsletter_delivery_request(actor uuid,payload jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare act text:=payload->>'action'; i public.editorial_issues; job public.editorial_newsletter_deliveries; send_at timestamptz; mail jsonb;
begin
 if not exists(select 1 from public.social_admins where user_id=actor and is_active and not is_blocked and (role='admin' or 'editorial'=any(access_areas))) then
  raise exception 'Keine Berechtigung für die Redaktion.';
 end if;
 select * into strict i from public.editorial_issues where id=(payload->>'issueId')::uuid for update;
 if i.kind<>'newsletter' then raise exception 'Diese Aktion ist nur für Newsletter verfügbar.';end if;
 if i.version is distinct from (payload->>'version')::integer then raise exception 'Die Ausgabe wurde geändert. Bitte neu laden.';end if;
 select * into job from public.editorial_newsletter_deliveries where issue_id=i.id for update;
 if act='cancel' then
  if job.status is distinct from 'scheduled' or job.first_attempt_at is not null then raise exception 'Dieser Versand kann nicht mehr zurückgenommen werden.';end if;
  update public.editorial_newsletter_deliveries set status='cancelled',last_error='Freigabe zurückgenommen.',updated_at=now() where id=job.id returning * into job;
  return jsonb_build_object('delivery',to_jsonb(job)-array['email','snapshot','lease_id']);
 end if;
 if act not in ('prepare','approve') or act is null then raise exception 'Unbekannte Newsletter-Aktion.';end if;
 if job.first_attempt_at is not null or job.status in ('scheduled','processing','retry','sent','needs_review') then raise exception 'Für diese Ausgabe besteht bereits ein Versandauftrag.';end if;
 if i.previewed_version is distinct from i.version then raise exception 'Bitte zuerst die aktuelle E-Mail-Vorschau prüfen.';end if;
 if not exists(select 1 from public.editorial_articles where issue_id=i.id) and jsonb_array_length(coalesce(i.newsletter_selection->'articles','[]'::jsonb))=0 then
  raise exception 'Bitte zuerst Newsletter-Beiträge hinzufügen.';
 end if;
 if exists(select 1 from public.editorial_articles where issue_id=i.id and (status<>'ready' or btrim(body)='')) then raise exception 'Bitte alle Newsletter-Beiträge ausfüllen und freigeben.';end if;
 send_at:=(i.publishes_on+i.newsletter_send_time) at time zone 'Europe/Berlin';
 if send_at<=clock_timestamp() then raise exception 'Der Versandtermin liegt in der Vergangenheit. Bitte unter Planung & Termine einen zukünftigen Zeitpunkt wählen.';end if;
 if send_at at time zone 'Europe/Berlin'<>i.publishes_on+i.newsletter_send_time then raise exception 'Diese Uhrzeit existiert wegen der Zeitumstellung nicht. Bitte eine andere Uhrzeit wählen.';end if;
 if act='prepare' then return jsonb_build_object('snapshot',private.newsletter_delivery_snapshot(i.id),'scheduledAt',send_at,'recipient','jerome.ernsberger@gmail.com');end if;
 if payload->>'confirmation' is distinct from 'FREIGABE' then raise exception 'Bitte zur Bestätigung exakt FREIGABE eingeben.';end if;
 mail:=payload->'email';
 if jsonb_typeof(mail) is distinct from 'object' or coalesce(mail->>'from','')='' or coalesce(mail->>'subject','')='' or coalesce(mail->>'html','')='' or coalesce(mail->>'text','')='' or octet_length(mail::text)>2097152
   or mail ?| array['to','cc','bcc','scheduled_at'] then raise exception 'Ungültige Versandfassung.';end if;
 insert into public.editorial_newsletter_deliveries(issue_id,issue_version,status,scheduled_at,approved_by,snapshot,email)
 values(i.id,i.version,'scheduled',send_at,actor,private.newsletter_delivery_snapshot(i.id),mail)
 on conflict(issue_id) do update set id=gen_random_uuid(),issue_version=excluded.issue_version,status='scheduled',scheduled_at=excluded.scheduled_at,
 approved_by=actor,approved_at=now(),snapshot=excluded.snapshot,email=excluded.email,last_error=null,updated_at=now()
 returning * into job;
 return jsonb_build_object('delivery',to_jsonb(job)-array['email','snapshot','lease_id']);
end $$;

-- Never send a changed edition; an in-flight request must finish first.
create function private.newsletter_delivery_issue_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare job public.editorial_newsletter_deliveries;
begin
 if tg_op='UPDATE' and new.version=old.version then return new;end if;
 select * into job from public.editorial_newsletter_deliveries where issue_id=old.id for update;
 if job.status in ('processing','retry','needs_review') or (tg_op='DELETE' and job.first_attempt_at is not null) then
  raise exception 'Der Versand wurde bereits gestartet. Bitte zuerst den Versandstatus prüfen.';
 end if;
 if tg_op='DELETE' then delete from public.editorial_newsletter_deliveries where issue_id=old.id;return old;end if;
 update public.editorial_newsletter_deliveries set status='cancelled',last_error='Ausgabe geändert. Vorschau und Freigabe erneut erforderlich.',updated_at=now()
 where issue_id=old.id and status='scheduled';
 return new;
end $$;
create trigger newsletter_delivery_issue_changed after update on public.editorial_issues for each row execute function private.newsletter_delivery_issue_guard();
create trigger newsletter_delivery_issue_deleted before delete on public.editorial_issues for each row execute function private.newsletter_delivery_issue_guard();

-- Service-only worker; the Edge Function authenticates the cron secret.
create function public.newsletter_delivery_worker(payload jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare act text:=payload->>'action'; job public.editorial_newsletter_deliveries; i public.editorial_issues;
begin
 if act='claim' then
  -- Lock issues before jobs, matching editors and approval transactions.
  select issue.* into i from public.editorial_issues issue
  where exists(select 1 from public.editorial_newsletter_deliveries d where d.issue_id=issue.id and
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

revoke all on function private.newsletter_delivery_snapshot(uuid),private.newsletter_delivery_issue_guard(),public.newsletter_delivery_request(uuid,jsonb),public.newsletter_delivery_worker(jsonb) from public,anon,authenticated;
grant execute on function private.newsletter_delivery_snapshot(uuid),private.newsletter_delivery_issue_guard(),public.newsletter_delivery_request(uuid,jsonb),public.newsletter_delivery_worker(jsonb) to service_role;

select cron.schedule('bsv-newsletter-delivery','* * * * *',$cron$
 select net.http_post(url:='https://maejihwjzxkmthjavgnx.supabase.co/functions/v1/newsletter-delivery',
  headers:=jsonb_build_object('Content-Type','application/json','x-bsv-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='social_worker_cron_secret' limit 1)),
  body:=jsonb_build_object('trigger','cron'),timeout_milliseconds:=30000)
 where exists(select 1 from public.editorial_newsletter_deliveries where
  (status in ('scheduled','retry') and scheduled_at<=now() and coalesce(next_attempt_at,scheduled_at)<=now()) or (status='processing' and leased_until<now()));
$cron$);
