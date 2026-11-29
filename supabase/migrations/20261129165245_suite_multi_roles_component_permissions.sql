begin;
-- Existing grants are expanded, never removed; legacy clients can still submit editorial.
create or replace function private.suite_mapped_areas(areas text[]) returns text[] language sql immutable set search_path='' as $$
 select coalesce(array_agg(distinct leaf order by leaf),'{}'::text[]) from unnest(coalesce(areas,'{}'::text[])) source
 cross join lateral unnest(case source when 'editorial' then array['stadium','newsletter','events'] when 'administration' then array['corporate_identity','club_crests','social_media_admin'] else array[source] end) leaf
$$;
alter table public.social_suite_roles drop constraint social_suite_roles_areas_check;
alter table public.social_admins drop constraint social_admins_access_areas_check;
alter table public.social_admins drop constraint social_admins_extra_areas_check;
alter table public.social_suite_roles add constraint social_suite_roles_areas_check check(access_areas <@ array['social_media','social_media_admin','sponsoring','stadium','newsletter','events','referees','corporate_identity','club_crests','trainer_management','trainer_compensation','trainer_contracts','hall_training','resources','cashbook','user_management','editorial']::text[]);
alter table public.social_admins add constraint social_admins_access_areas_check check(access_areas <@ array['social_media','social_media_admin','sponsoring','stadium','newsletter','events','referees','corporate_identity','club_crests','trainer_management','trainer_compensation','trainer_contracts','hall_training','resources','cashbook','user_management','editorial']::text[]);
alter table public.social_admins add constraint social_admins_extra_areas_check check(extra_access_areas <@ array['social_media','social_media_admin','sponsoring','stadium','newsletter','events','referees','corporate_identity','club_crests','trainer_management','trainer_compensation','trainer_contracts','hall_training','resources','cashbook','editorial']::text[]);
alter table public.social_admins add column suite_role_keys text[] not null default '{}';
update public.social_admins set suite_role_keys=array[suite_role_key];
alter table public.social_admins add constraint social_admins_suite_role_keys_check check(cardinality(suite_role_keys) between 1 and 20 and array_position(suite_role_keys,null) is null);
update public.social_suite_roles set access_areas=private.suite_mapped_areas(access_areas),updated_at=now();
update public.social_suite_roles set access_areas=array['social_media','social_media_admin','sponsoring','stadium','newsletter','events','referees','corporate_identity','club_crests','trainer_management','trainer_compensation','trainer_contracts','hall_training','resources','cashbook','user_management']::text[] where key='admin';
update public.social_suite_roles set label='Trainer / Betreuer' where key='trainer';
insert into public.social_suite_roles(key,label,access_areas) values
 ('club-office','Vereinsverwaltung',array['events','trainer_management']),
 ('board','Vorstand',array['events','trainer_management','hall_training','resources']),
 ('editorial','Redaktion',array['stadium','newsletter']),
 ('events','Veranstaltungen',array['events','resources']),
 ('supporters','Förderverein',array['events','resources']);

create function private.suite_role_areas(keys text[]) returns text[] language sql stable security invoker set search_path='' as $$
 select private.suite_mapped_areas(coalesce(array_agg(distinct area),'{}'::text[])) from public.social_suite_roles r cross join lateral unnest(r.access_areas) area where r.key=any(keys)
$$;
create function private.suite_primary_role(keys text[],preferred text default null) returns text language sql immutable set search_path='' as $$
 select key from unnest(keys) key order by case key when 'admin' then 0 when 'cashier' then 1 when 'youth-leadership' then 2 when 'trainer' then 3 else 4 end,case when key=preferred then 0 else 1 end,key limit 1
$$;

create or replace function private.suite_member_access() returns trigger language plpgsql security invoker set search_path='' as $$
declare base text[]; account private.cashbook_accounts; person public.social_people;
begin
 if tg_op='INSERT' and new.first_name='' then
  select * into account from private.cashbook_accounts where suite_user_id=new.user_id;
  if found then
   select * into person from public.social_people where id=account.person_id;
   new.first_name:=split_part(person.display_name,' ',1);new.last_name:=substr(person.display_name,length(new.first_name)+2);new.username:=account.username;
   if new.role<>'admin' then new.suite_role_key:=case when account.role='cashier' then 'cashier' when private.cashbook_is_youth_leader(account.person_id) then 'youth-leadership' else 'trainer' end;end if;
  end if;
 end if;
 if tg_op='INSERT' then
  if new.role='admin' then new.suite_role_keys:=array['admin'];end if;
  if cardinality(new.suite_role_keys)=0 then new.suite_role_keys:=array[new.suite_role_key];end if;
 elsif new.suite_role_keys=old.suite_role_keys and new.suite_role_key is distinct from old.suite_role_key then
  new.suite_role_keys:=array_remove(old.suite_role_keys,old.suite_role_key)||new.suite_role_key;
 end if;
 select array_agg(distinct key order by key) into new.suite_role_keys from unnest(new.suite_role_keys) key;
 if coalesce(cardinality(new.suite_role_keys),0)<1 or exists(select 1 from unnest(new.suite_role_keys) as requested(role_key) where requested.role_key is null or not exists(select 1 from public.social_suite_roles r where r.key=requested.role_key)) then raise exception 'Bitte gültige Suite-Rollen auswählen.';end if;
 new.suite_role_key:=private.suite_primary_role(new.suite_role_keys,new.suite_role_key);
 base:=private.suite_role_areas(new.suite_role_keys);
 -- Service-only cashbook linking may still write an additive access_areas grant.
 if tg_op='INSERT' or (new.access_areas is distinct from old.access_areas and new.extra_access_areas=old.extra_access_areas and new.suite_role_keys=old.suite_role_keys) then
  new.extra_access_areas:=(select coalesce(array_agg(distinct a),'{}'::text[]) from unnest(new.extra_access_areas||private.suite_mapped_areas(new.access_areas)) a where a<>all(base) and a<>'user_management');
 end if;
 new.extra_access_areas:=private.suite_mapped_areas(new.extra_access_areas);
 new.role:=case when 'admin'=any(new.suite_role_keys) then 'admin' else 'sm-team' end;
 new.access_areas:=private.suite_mapped_areas(base||new.extra_access_areas);
 new.username:=nullif(lower(trim(new.username)),'');
 return new;
end $$;
update public.social_admins set extra_access_areas=private.suite_mapped_areas(extra_access_areas) where role='admin' or 'editorial'=any(access_areas) or 'editorial'=any(extra_access_areas);

create or replace function private.suite_users_request_base(actor uuid,payload jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare act text:=payload->>'action'; member public.social_admins; target public.social_admins; selected uuid[]; target_role text; target_roles text[]; inherited text[]; extras text[]; areas text[]; role_row public.social_suite_roles; roles jsonb; operation text; ids jsonb;
begin
 if act='identity' then
  select * into member from public.social_admins where user_id=actor and is_active and not is_blocked;
  if not found then return jsonb_build_object('error','not_authorized','status',403);end if;
  return (select jsonb_build_object('userId',member.user_id,'personId',member.person_id,'email',case when member.email like '%@suite.bsvnordstern.invalid' then '' else member.email end,'firstName',member.first_name,'lastName',member.last_name,'name',trim(member.first_name||' '||member.last_name),'username',member.username,'role',member.role,'roleKey',member.suite_role_key,'roleKeys',to_jsonb(member.suite_role_keys),'roleLabels',(select jsonb_agg(label order by label) from public.social_suite_roles where key=any(member.suite_role_keys)),'roleLabel',(select string_agg(label,' · ' order by label) from public.social_suite_roles where key=any(member.suite_role_keys)),'accessAreas',member.access_areas,'roleAreas',private.suite_role_areas(member.suite_role_keys),'extraAreas',member.extra_access_areas,'birthDate',p.birth_date,'teams',case when member.person_id is not null then private.hall_training_teams(member.person_id) when a.id is not null then private.cashbook_current_teams(a.person_id) else '[]'::jsonb end,'createdAt',member.created_at)
   from public.social_suite_roles r left join private.cashbook_accounts a on a.suite_user_id=member.user_id left join public.social_people p on p.id=coalesce(member.person_id,a.person_id) where r.key=member.suite_role_key);
 end if;
 -- Serialize admin changes, so concurrent demotions/deletions cannot remove the last admin.
 perform pg_advisory_xact_lock(1956,1101);
 select * into member from public.social_admins where user_id=actor and is_active and not is_blocked and role='admin' for update;
 if not found then return jsonb_build_object('error','Nur Super-Admins verwalten Benutzer und Rollen.','status',403);end if;
 if act='roles' then return jsonb_build_object('roles',(select jsonb_agg(to_jsonb(r) order by r.label) from public.social_suite_roles r));
 elsif act='save_role' then
  select * into role_row from public.social_suite_roles where key=payload->>'key' for update;
  if not found then return jsonb_build_object('error','Rolle wurde nicht gefunden.','status',404);end if;
  if role_row.protected then return jsonb_build_object('error','Die Super-Admin-Rolle bleibt unveränderlich.','status',403);end if;
  select coalesce(array_agg(distinct a),'{}'::text[]) into areas from jsonb_array_elements_text(payload->'accessAreas') a;
  if 'user_management'=any(areas) then return jsonb_build_object('error','Benutzerverwaltung bleibt Super-Admins vorbehalten.','status',403);end if;
  update public.social_suite_roles set access_areas=private.suite_mapped_areas(areas),updated_at=now() where key=role_row.key;
  update public.social_admins set suite_role_key=suite_role_key where role_row.key=any(suite_role_keys);
 elsif act in ('save_member','create_member') then
  if payload ? 'roleKeys' then
   if jsonb_typeof(payload->'roleKeys')<>'array' then return jsonb_build_object('error','Bitte gültige Rollen auswählen.','status',400);end if;
   select array_agg(distinct key order by key) into target_roles from jsonb_array_elements_text(payload->'roleKeys') key;
  else target_roles:=array[payload->>'roleKey'];end if;
  if coalesce(cardinality(target_roles),0)<1 or cardinality(target_roles)>20 or exists(select 1 from unnest(target_roles) as requested(role_key) where requested.role_key is null or not exists(select 1 from public.social_suite_roles r where r.key=requested.role_key)) then return jsonb_build_object('error','Bitte gültige Rollen auswählen.','status',400);end if;
  target_role:=private.suite_primary_role(target_roles,payload->>'roleKey');
  inherited:=private.suite_role_areas(target_roles);
  if (payload->>'userId')::uuid=actor then return jsonb_build_object('error','Der eigene Super-Admin-Zugang kann hier nicht verändert werden.','status',403);end if;
  select coalesce(array_agg(distinct a),'{}'::text[]) into extras from unnest(private.suite_mapped_areas(array(select jsonb_array_elements_text(payload->'extraAreas')))) a where a<>all(inherited);
  if 'user_management'=any(extras) then return jsonb_build_object('error','Benutzerverwaltung bleibt Super-Admins vorbehalten.','status',403);end if;
  select * into target from public.social_admins where user_id=(payload->>'userId')::uuid;
  if coalesce(payload->>'username','') !~ '^[a-z]{2,30}$' or (not (act='save_member' and target.first_name='' and target.last_name='' and coalesce(payload->>'firstName','')='' and coalesce(payload->>'lastName','')='') and (coalesce(length(trim(payload->>'firstName')),0)<1 or coalesce(length(trim(payload->>'lastName')),0)<1)) then return jsonb_build_object('error','Vorname, Nachname und ein Login aus 2 bis 30 Buchstaben sind erforderlich.','status',400);end if;
  if act='create_member' then
   insert into public.social_admins(user_id,email,role,is_active,first_name,last_name,username,suite_role_key,suite_role_keys,extra_access_areas,access_areas,person_id)
    values((payload->>'userId')::uuid,payload->>'email',case when target_role='admin' then 'admin' else 'sm-team' end,coalesce((payload->>'isActive')::boolean,true),trim(payload->>'firstName'),trim(payload->>'lastName'),payload->>'username',target_role,target_roles,extras,inherited||extras,nullif(payload->>'personId','')::uuid);
  else
   update public.social_admins set first_name=trim(payload->>'firstName'),last_name=trim(payload->>'lastName'),username=payload->>'username',suite_role_key=target_role,suite_role_keys=target_roles,extra_access_areas=extras where user_id=(payload->>'userId')::uuid;
   if not found then return jsonb_build_object('error','Benutzer wurde nicht gefunden.','status',404);end if;
  end if;
  -- Keep the cashbook alias in sync; immutable ledger names/timestamps stay untouched.
  update private.cashbook_accounts set username=payload->>'username' where suite_user_id=(payload->>'userId')::uuid;
  update public.social_people set display_name=trim(payload->>'firstName')||' '||trim(payload->>'lastName') where id=(select person_id from private.cashbook_accounts where suite_user_id=(payload->>'userId')::uuid);
 elsif act in ('bulk_state','prepare_delete') then
  select array_agg(distinct id::uuid) into selected from jsonb_array_elements_text(payload->'userIds') id;
  if coalesce(cardinality(selected),0)<1 or cardinality(selected)>100 then return jsonb_build_object('error','Bitte 1 bis 100 Benutzer auswählen.','status',400);end if;
  if actor=any(selected) then return jsonb_build_object('error','Der eigene Super-Admin-Zugang kann nicht ausgewählt werden.','status',403);end if;
  if (select count(*) from public.social_admins where user_id=any(selected))<>cardinality(selected) then return jsonb_build_object('error','Die Auswahl ist veraltet. Bitte neu laden.','status',409);end if;
  operation:=case when act='prepare_delete' then 'delete' else payload->>'operation' end;
  if operation not in ('activate','deactivate','block','unblock','delete') then return jsonb_build_object('error','Unbekannte Benutzeraktion.','status',400);end if;
  update public.social_admins set is_active=case when operation in ('deactivate','block','delete') then false when operation in ('activate','unblock') then true else is_active end,
   is_blocked=operation in ('block','delete') where user_id=any(selected);
  return jsonb_build_object('ok',true,'userIds',to_jsonb(selected));
 else return jsonb_build_object('error','Unbekannte Benutzeraktion.','status',400);end if;
 return jsonb_build_object('ok',true);
end $$;

revoke all on function private.suite_role_areas(text[]),private.suite_primary_role(text[],text),private.suite_mapped_areas(text[]),private.suite_member_access(),private.suite_users_request_base(uuid,jsonb) from public,anon,authenticated;
grant execute on function private.suite_role_areas(text[]),private.suite_primary_role(text[],text),private.suite_mapped_areas(text[]),private.suite_member_access(),private.suite_users_request_base(uuid,jsonb) to service_role;
-- Organizational roles must not hide trainer eligibility or youth leadership.
do $$
declare definition text;
begin
 select pg_get_functiondef('public.hall_training_request(uuid,jsonb)'::regprocedure) into definition;
 definition:=replace(definition, 'm.suite_role_key=''trainer''', '''trainer''=any(m.suite_role_keys)');
 definition:=replace(definition, 'target.suite_role_key<>''trainer''', 'not ''trainer''=any(target.suite_role_keys)');
 execute definition;
 select pg_get_functiondef('public.cashbook_request(uuid,jsonb)'::regprocedure) into definition;
 definition:=replace(definition, 'suite_role_key=''youth-leadership''', '''youth-leadership''=any(suite_role_keys)');
 execute definition;
end $$;
drop trigger social_admins_cashbook_access on public.social_admins;
create trigger social_admins_cashbook_access after insert or update of access_areas,extra_access_areas,suite_role_key,suite_role_keys,person_id,is_active,is_blocked,username
 on public.social_admins for each row execute function private.suite_cashbook_access_sync();

commit;
