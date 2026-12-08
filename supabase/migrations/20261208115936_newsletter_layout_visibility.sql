-- Store visibility alongside the saved newsletter order. Both lists are bounded.
alter table public.editorial_issues
  drop constraint editorial_newsletter_settings_object,
  add constraint editorial_newsletter_settings_object check (
    newsletter_settings is null or (
      kind='newsletter' and jsonb_typeof(newsletter_settings)='object'
      and octet_length(newsletter_settings::text)<=65536
      and (not (newsletter_settings ? 'layoutHidden') or jsonb_typeof(newsletter_settings->'layoutHidden')='array')
    )
  );

create function private.newsletter_article_visible(settings jsonb, layout_key text, article_kind text)
returns boolean language sql immutable security invoker set search_path='' as $$
  select not coalesce((settings->'layoutHidden') ? layout_key, false)
    and not (coalesce(article_kind='event',false) and coalesce((settings->'layoutHidden') ? 'block:announcements',false));
$$;
revoke all on function private.newsletter_article_visible(jsonb,text,text) from public,anon,authenticated;
grant execute on function private.newsletter_article_visible(jsonb,text,text) to service_role;

create or replace function private.newsletter_delivery_snapshot(target uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  frozen jsonb:=private.editorial_snapshot(target);
  settings jsonb:=frozen->'newsletter_settings';
  selection jsonb:=frozen->'newsletter_selection';
  own jsonb;
  imported jsonb;
begin
  select coalesce(jsonb_agg(a.value order by a.ordinality),'[]'::jsonb) into own
  from jsonb_array_elements(frozen->'articles') with ordinality a(value,ordinality)
  where private.newsletter_article_visible(settings,'own:'||(a.value->>'id'),a.value->>'kind');
  frozen:=jsonb_set(frozen,'{articles}',own);
  if jsonb_array_length(coalesce(selection->'articles','[]'::jsonb))>0 then
    select coalesce(jsonb_agg(a.value||jsonb_build_object('body',coalesce(full_article.value->>'body',a.value->>'excerpt')) order by a.ordinality),'[]'::jsonb) into imported
    from jsonb_array_elements(selection->'articles') with ordinality a(value,ordinality)
    left join public.editorial_publications p on p.issue_id=(selection->>'issue_id')::uuid and p.issue_version=(selection->>'issue_version')::integer
    left join lateral (select value from jsonb_array_elements(p.snapshot->'articles') where value->>'id'=a.value->>'id') full_article on true
    where private.newsletter_article_visible(settings,'stadium:'||(a.value->>'id'),a.value->>'kind');
    frozen:=jsonb_set(frozen,'{newsletter_selection,articles}',imported);
  end if;
  if (settings->'layoutHidden') ? 'block:announcements' then
    frozen:=jsonb_set(frozen,'{newsletter_calendar}','null'::jsonb);
  end if;
  return frozen;
end $$;

-- Keep the existing delivery transaction and validate only selected material.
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
