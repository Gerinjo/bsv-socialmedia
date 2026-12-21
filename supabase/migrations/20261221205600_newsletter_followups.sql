-- A follow-up always belongs to a completed delivery. The original, its
-- publication, and the regular scheduled delivery queue remain unchanged.
create table public.editorial_newsletter_followups (
 id uuid primary key default gen_random_uuid(),
 delivery_id uuid not null references public.editorial_newsletter_deliveries(id) on delete cascade,
 approved_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 status text not null default 'preparing' check(status in ('preparing','processing','sent','cancelled','needs_review')),
 subscriber_count integer not null check(subscriber_count>0),
 recipient_keys text[] not null check(cardinality(recipient_keys)=subscriber_count*2),
 segment_id uuid unique,
 broadcast_id uuid unique,
 sent_at timestamptz,
 check ((status='sent')=(sent_at is not null)),
 check ((status in ('preparing','cancelled'))=(broadcast_id is null)),
 check ((segment_id is null)=(broadcast_id is null))
);
alter table public.editorial_newsletter_followups enable row level security;
revoke all on public.editorial_newsletter_followups from public,anon,authenticated,service_role;
grant select,insert,update on public.editorial_newsletter_followups to service_role;
create policy newsletter_followups_private on public.editorial_newsletter_followups
 for all to anon,authenticated using(false) with check(false);
create index newsletter_followups_approved_by on public.editorial_newsletter_followups(approved_by);
create index newsletter_followups_delivery on public.editorial_newsletter_followups(delivery_id,created_at desc);
create unique index newsletter_followups_pending on public.editorial_newsletter_followups(delivery_id)
 where status in ('preparing','processing','needs_review');

create function private.newsletter_followup_delete_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if exists(select from public.editorial_newsletter_followups where delivery_id=old.id and
   (status in ('processing','needs_review') or (status='preparing' and created_at>now()-interval '10 minutes'))) then
  raise exception 'Bitte zuerst den Status des Nachversands prüfen.';
 end if;
 return old;
end $$;
revoke all on function private.newsletter_followup_delete_guard() from public,anon,authenticated;
grant execute on function private.newsletter_followup_delete_guard() to service_role;
create trigger newsletter_followup_delete before delete on public.editorial_newsletter_deliveries
 for each row execute function private.newsletter_followup_delete_guard();

-- Only the server can supply recipient fingerprints. Serialize confirmations
-- on the original delivery, never across a network request.
create function public.newsletter_followup_request(actor uuid,payload jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 act text:=payload->>'action';
 i public.editorial_issues;
 d public.editorial_newsletter_deliveries;
 f public.editorial_newsletter_followups;
 keys text[];
begin
 if act in ('source','reserve','pin') then
  if not exists(select from public.social_admins where user_id=actor and is_active and not is_blocked
    and (role='admin' or 'editorial'=any(access_areas) or 'newsletter'=any(access_areas))) then
   raise exception 'Keine Berechtigung für Newsletter.';
  end if;
  select * into i from public.editorial_issues where id=(payload->>'issueId')::uuid and kind='newsletter' for update;
  if not found or i.version is distinct from (payload->>'version')::integer then
   raise exception 'Die Ausgabe wurde geändert. Bitte neu laden.';
  end if;
  select * into d from public.editorial_newsletter_deliveries where issue_id=i.id and audience='subscribers'
   and status='sent' and sent_at is not null and broadcast_id is not null for update;
  if not found then raise exception 'Kein abgeschlossener Abonnentenversand für diese Ausgabe.';end if;
  if act='source' then
   return jsonb_build_object('id',d.id,'issueVersion',d.issue_version,'email',d.email,'sentAt',d.sent_at,
    'broadcastId',d.broadcast_id,'editors',d.recipient || d.additional_recipients,'copies',d.editorial_copies,
    'history',coalesce((select jsonb_agg(jsonb_build_object('status',h.status,'keys',h.recipient_keys,
       'broadcastId',h.broadcast_id,'sentAt',h.sent_at)) from public.editorial_newsletter_followups h
       where h.delivery_id=d.id and h.status<>'cancelled' and
        (h.status<>'preparing' or h.created_at>now()-interval '10 minutes')),'[]'::jsonb));
  end if;
  if d.id is distinct from (payload->>'deliveryId')::uuid then raise exception 'Ungültige Versandfassung.';end if;
  if act='reserve' then
   if payload->>'confirmation' is distinct from 'NACHSENDEN' then raise exception 'Bitte NACHSENDEN eingeben.';end if;
   keys:=array(select jsonb_array_elements_text(payload->'keys'));
   if cardinality(keys)=0 or cardinality(keys)<>2*(payload->>'count')::int
    or exists(select from unnest(keys) k where k is null or k !~ '^[a-f0-9]{64}$')
    or cardinality(keys)<>(select count(distinct k) from unnest(keys) k) then
    raise exception 'Ungültige Empfängerauswahl.';
   end if;
   -- An abandoned preparation can expire safely. A pinned send never expires.
   update public.editorial_newsletter_followups set status='cancelled' where delivery_id=d.id
    and status='preparing' and created_at<=now()-interval '10 minutes';
   if exists(select from public.editorial_newsletter_followups where delivery_id=d.id and status<>'cancelled'
      and (status<>'sent' or recipient_keys && keys)) then
    raise exception 'Nachversand bereits gestartet. Bitte das Versandprotokoll prüfen.';
   end if;
   insert into public.editorial_newsletter_followups(delivery_id,approved_by,subscriber_count,recipient_keys)
    values(d.id,actor,(payload->>'count')::int,keys) returning * into f;
   return jsonb_build_object('id',f.id);
  end if;
  update public.editorial_newsletter_followups set status='processing',segment_id=(payload->>'segmentId')::uuid,
    broadcast_id=(payload->>'broadcastId')::uuid
   where id=(payload->>'id')::uuid and approved_by=actor and delivery_id=d.id and status='preparing'
    and created_at>now()-interval '10 minutes' and (payload->>'broadcastId')::uuid<>d.broadcast_id;
 elsif act in ('sent','needs_review','cancelled') then
  -- Even if the editor's permissions change after submission, record its outcome.
  update public.editorial_newsletter_followups set status=act,sent_at=case when act='sent' then now() end
   where id=(payload->>'id')::uuid and approved_by=actor and delivery_id=(payload->>'deliveryId')::uuid
    and ((act='cancelled' and status='preparing') or
         (act<>'cancelled' and status='processing' and broadcast_id=(payload->>'broadcastId')::uuid));
 else raise exception 'Unbekannte Nachversand-Aktion.';
 end if;
 if not found then raise exception 'Veralteter Nachversand. Bitte das Versandprotokoll prüfen.';end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.newsletter_followup_request(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.newsletter_followup_request(uuid,jsonb) to service_role;
