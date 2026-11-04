-- Enrich the already authorized directory response; never return signature contents.
create or replace function public.trainer_contract_request(actor uuid,payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 perform pg_advisory_xact_lock(7041956);
 result:=private.trainer_contract_request_before_finances(actor,payload);
 if result ? 'error' then return result;end if;
 if payload->>'action' in ('list','source') then
  result:=result||jsonb_build_object(
   'people',(select coalesce(jsonb_agg(p||jsonb_build_object('photoSource',private.employee_photo_source((p->>'id')::uuid,'trainer')) order by n),'[]') from jsonb_array_elements(result->'people') with ordinality rows(p,n)),
   'contracts',(select coalesce(jsonb_agg(c||jsonb_build_object(
    'photoSource',private.employee_photo_source((c->>'personId')::uuid,'trainer'),
    'clubComplete',exists(select 1 from private.trainer_contract_signatures s where s.contract_id=t.id and s.part='club'),
    'guardianRequired',coalesce(nullif(t.snapshot->>'start','')::date < (nullif(t.snapshot->>'birthDate','')::date+interval '18 years')::date,false),
    'taxReviewRequired',private.trainer_contract_tax_review(t),
    'canCountersign',coalesce(m.is_active and not m.is_blocked and (m.role='admin' or 'trainer_contracts'=any(m.access_areas)) and m.person_id is distinct from t.person_id and nullif(trim(m.first_name),'') is not null and nullif(trim(m.last_name),'') is not null and not exists(select 1 from private.trainer_contract_signatures s where s.contract_id=t.id and s.part='agreement' and s.actor=actor),false)
   ) order by n),'[]')
   from jsonb_array_elements(result->'contracts') with ordinality rows(c,n)
   join private.trainer_contracts t on t.id=(c->>'id')::uuid
   join public.social_admins m on m.user_id=actor)
  );
 elsif payload->>'action'='get' then
  result:=result||jsonb_build_object('photoSource',private.employee_photo_source((result->>'person_id')::uuid,'trainer'));
 end if;
 return result;
end $$;
revoke all on function public.trainer_contract_request(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.trainer_contract_request(uuid,jsonb) to service_role;
