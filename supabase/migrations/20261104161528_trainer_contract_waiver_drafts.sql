-- Editable intentions remain separate from immutable signed declarations.
alter table private.trainer_contracts add column waiver_drafts jsonb not null default '{}' check(jsonb_typeof(waiver_drafts)='object');
create table private.trainer_contract_waiver_draft_revisions(
 contract_id uuid not null references private.trainer_contracts(id) on delete cascade,
 part text not null check(part in ('waiver_november','waiver_maerz','waiver_juni')),
 revision bigint not null check(revision>0),
 actor uuid not null,
 saved_at timestamptz not null default clock_timestamp(),
 draft jsonb not null check(jsonb_typeof(draft)='object'),
 primary key(contract_id,part,revision)
);
alter table private.trainer_contract_waiver_draft_revisions enable row level security;
revoke all on private.trainer_contract_waiver_draft_revisions from public,anon,authenticated;
grant select,insert on private.trainer_contract_waiver_draft_revisions to service_role;

CREATE OR REPLACE FUNCTION private.trainer_contract_portal_record(contract private.trainer_contracts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select (to_jsonb(contract)-array['document_path','signed_path','guardian_path','guardian_consents','document_hash','signed_hash','guardian_hash','waiver_drafts'])||jsonb_build_object('waiverDrafts',contract.waiver_drafts,'taxReviewRequired',private.trainer_contract_tax_review(contract),'documentHash',contract.document_hash,'hasDocument',contract.document_path is not null,'hasSignedDocument',contract.signed_path is not null,'guardianConfirmed',contract.guardian_path is not null,'guardianConsents',(select coalesce(jsonb_object_agg(e.key,e.value-array['path','hash','actor','documentHash']),'{}') from jsonb_each(contract.guardian_consents) e),'portalVersion',contract.portal_version,'reference','TV-'||replace(contract.season,'/','-')||'-'||lpad(contract.number::text,5,'0'),'signatures',(select coalesce(jsonb_agg(to_jsonb(s)-array['pdf_path','pdf_hash'] order by s.signed_at,s.part),'[]') from private.trainer_contract_signatures s where s.contract_id=contract.id));
$function$;

alter function public.trainer_contract_portal_request(uuid,jsonb) rename to trainer_contract_portal_request_before_drafts;
alter function public.trainer_contract_portal_request_before_drafts(uuid,jsonb) set schema private;
revoke all on function private.trainer_contract_portal_request_before_drafts(uuid,jsonb) from public,anon,authenticated;
grant execute on function private.trainer_contract_portal_request_before_drafts(uuid,jsonb) to service_role;
create function public.trainer_contract_portal_request(actor uuid,payload jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
#variable_conflict use_variable
declare act text:=payload->>'action';part text:=payload->>'part';result jsonb;c private.trainer_contracts;member public.social_admins;v jsonb:=payload->'values';draft jsonb;previous jsonb;stamp timestamptz:=clock_timestamp();today date:=(stamp at time zone 'Europe/Berlin')::date;due date;planned date;batch_year int;batch_month int;months int[];amount bigint;paid bigint;revision bigint;
begin
 perform pg_advisory_xact_lock(7041956);
 if act='save_waiver_draft' or (act='sign' and part in ('waiver_november','waiver_maerz','waiver_juni')) then
  result:=private.trainer_contract_portal_request_before_drafts(actor,jsonb_build_object('action','get','id',payload->>'id'));
  if result ? 'error' then return result;end if;
  select * into c from private.trainer_contracts t where t.id=(payload->>'id')::uuid for update;
  previous:=c.waiver_drafts->part;
  if act='sign' then
   if previous is not null and (v->>'choice' is distinct from previous->>'choice' or v->'payoutCents' is distinct from previous->'payoutCents' or v->'waivedCents' is distinct from previous->'waivedCents' or v->'amount' is distinct from previous->'amount' or v->>'due' is distinct from previous->>'due' or c.document_hash is distinct from previous->>'documentHash') then return jsonb_build_object('error','Die letzte gespeicherte Fassung ist gesperrt. Bitte unverändert bestätigen.','status',409);end if;
  else
   select * into member from public.social_admins m where m.user_id=actor;
   if member.person_id is null or member.person_id is distinct from c.person_id then return jsonb_build_object('error','Nur der zugeordnete Trainer darf seine Erklärung vorbereiten.','status',403);end if;
   if c.status<>'signed' or c.signed_path is null then return jsonb_build_object('error','Zuerst den Vertrag vollständig abschließen.','status',409);end if;
   if part is null or part not in ('waiver_november','waiver_maerz','waiver_juni') then return jsonb_build_object('error','Unbekannte Auszahlungsabfrage.','status',400);end if;
   if c.portal_version::text is distinct from payload->>'version' or c.document_hash is distinct from payload->>'documentHash' then return jsonb_build_object('error','Die Unterlagen wurden inzwischen geändert. Bitte neu laden.','status',409);end if;
   if exists(select 1 from private.trainer_contract_signatures s where s.contract_id=c.id and s.part=part) then return jsonb_build_object('error','Diese Erklärung ist bereits unterschrieben.','status',409);end if;
   if part='waiver_november' then batch_year:=substring(c.season,1,4)::int;batch_month:=11;months:=array[7,8,9,10,11];elsif part='waiver_maerz' then batch_year:=substring(c.season,6,4)::int;batch_month:=3;months:=array[12,1,2,3];else batch_year:=substring(c.season,6,4)::int;batch_month:=6;months:=array[4,5,6];end if;
   due:=private.trainer_contract_due(batch_year,batch_month);planned:=greatest(due,(c.snapshot->>'start')::date);
   if today>=planned then return jsonb_build_object('error','Der Stichtag ist erreicht. Die letzte gespeicherte Fassung kann jetzt abschließend unterschrieben werden.','status',409);end if;
   select (c.snapshot->>'monthlyCents')::bigint*count(*) into amount from jsonb_array_elements_text(c.snapshot->'paidMonths') m where m.value::int=any(months) and make_date(case when m.value::int>=7 then substring(c.season,1,4)::int else substring(c.season,6,4)::int end,m.value::int,1)<=(c.snapshot->>'end')::date and (make_date(case when m.value::int>=7 then substring(c.season,1,4)::int else substring(c.season,6,4)::int end,m.value::int,1)+interval '1 month -1 day')::date>=(c.snapshot->>'start')::date;
   if coalesce(amount,0)<=0 or jsonb_typeof(v) is distinct from 'object' or coalesce(v->>'choice','') not in ('payout','donate','partial') or jsonb_typeof(v->'payoutCents') is distinct from 'number' or coalesce(v->>'payoutCents','') !~ '^[0-9]{1,15}$' then return jsonb_build_object('error','Bitte genau eine gültige Auszahlungsoption wählen.','status',400);end if;
   paid:=(v->>'payoutCents')::bigint;
   if paid<0 or paid>amount or (v->>'choice'='payout' and paid<>amount) or (v->>'choice'='donate' and paid<>0) or (v->>'choice'='partial' and paid not between 1 and amount-1) then return jsonb_build_object('error','Auszahlungsbetrag und Auswahl passen nicht zusammen.','status',400);end if;
   revision:=coalesce((previous->>'version')::bigint,0)+1;
   draft:=jsonb_build_object('part',part,'choice',v->>'choice','payoutCents',paid,'waivedCents',amount-paid,'amount',amount,'due',due,'plannedFor',planned,'documentHash',c.document_hash,'version',revision,'createdAt',coalesce(previous->'createdAt',to_jsonb(stamp)),'updatedAt',stamp);
   insert into private.trainer_contract_waiver_draft_revisions(contract_id,part,revision,actor,saved_at,draft) values(c.id,part,revision,actor,stamp,draft);
   update private.trainer_contracts t set waiver_drafts=t.waiver_drafts||jsonb_build_object(part,draft),portal_version=t.portal_version+1,version=t.version+1,updated_at=stamp where t.id=c.id returning * into c;
   insert into private.trainer_contract_audit(contract_id,actor,action,version) values(c.id,actor,'prepare_'||part,c.version);
   return private.trainer_contract_portal_record(c);
  end if;
 end if;
 return private.trainer_contract_portal_request_before_drafts(actor,payload);
end $$;
revoke all on function public.trainer_contract_portal_request(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.trainer_contract_portal_request(uuid,jsonb) to service_role;
