-- Run inside a rolled-back transaction against the current schema.
do $$
declare actor uuid; target uuid:=gen_random_uuid(); response jsonb; expected text[];
begin
 select user_id into actor from public.social_admins where role='admin' and is_active and not is_blocked order by created_at limit 1;
 if actor is null then raise exception 'Test requires an existing admin';end if;
 insert into auth.users(id,email) values(target,'suite-multi-role-'||target||'@example.test');
 insert into public.social_admins(user_id,email,role,is_active,first_name,last_name,username,suite_role_key,suite_role_keys)
 values(target,'suite-multi-role-'||target||'@example.test','sm-team',true,'Rollen','Test','roletest','trainer',array['trainer','supporters']);
 select access_areas into expected from public.social_admins where user_id=target;
 if not expected @> array['events','resources','hall_training'] or expected && array['newsletter','stadium','user_management','trainer_management','cashbook'] then raise exception 'Invalid combined grants: %',expected;end if;
 response:=public.suite_users_request(target,'{"action":"identity"}');
 if not response->'roleKeys' @> '["trainer","supporters"]'::jsonb or not response->'roleAreas' @> '["events","resources","hall_training"]'::jsonb then raise exception 'Identity omits combined roles';end if;
 if public.suite_users_request(target,'{"action":"save_role","key":"supporters","accessAreas":[]}')->>'status'<>'403' then raise exception 'Non-admin edited role';end if;
 response:=public.suite_users_request(actor,'{"action":"save_role","key":"supporters","accessAreas":[]}');
 if response->>'ok'<>'true' or exists(select 1 from public.social_admins where user_id=target and ('events'=any(access_areas) or not 'resources'=any(access_areas))) then raise exception 'Role revocation not recomputed across assignments';end if;
 response:=public.suite_users_request(actor,jsonb_build_object('action','save_member','userId',target,'firstName','Rollen','lastName','Test','username','roletest','roleKeys',jsonb_build_array('trainer','editorial'),'extraAreas',jsonb_build_array('corporate_identity')));
 if response->>'ok'<>'true' then raise exception 'Save combined roles failed: %',response;end if;
 if not exists(select 1 from public.social_admins where user_id=target and access_areas @> array['hall_training','resources','stadium','newsletter','corporate_identity'] and not 'events'=any(access_areas)) then raise exception 'Combined update lost extras or kept removed role';end if;
 response:=public.suite_users_request(actor,jsonb_build_object('action','save_member','userId',target,'firstName','Rollen','lastName','Test','username','roletest','roleKeys',jsonb_build_array('trainer'),'extraAreas',jsonb_build_array('corporate_identity')));
 if response->>'ok'<>'true' or exists(select 1 from public.social_admins where user_id=target and access_areas && array['stadium','newsletter']) then raise exception 'Removed role retained inherited rights';end if;
 response:=public.suite_users_request(actor,jsonb_build_object('action','save_member','userId',target,'firstName','Rollen','lastName','Test','username','roletest','roleKeys',jsonb_build_array('missing-role'),'extraAreas','[]'::jsonb));
 if response->>'status'<>'400' then raise exception 'Unknown role accepted';end if;
 if (public.suite_users_request(actor,'{"action":"save_role","key":"events","accessAreas":["user_management"]}')->>'status')<>'403' then raise exception 'Delegated admin grant';end if;
 if (public.suite_users_request(actor,'{"action":"save_role","key":"admin","accessAreas":[]}')->>'status')<>'403' then raise exception 'Protected admin changed';end if;
 if (public.suite_users_request(actor,jsonb_build_object('action','save_member','userId',actor,'roleKeys',jsonb_build_array('trainer')))->>'status')<>'403' then raise exception 'Self demotion accepted';end if;
 if private.suite_primary_role(array['supporters','trainer'])<>'trainer' or private.suite_primary_role(array['trainer','cashier'])<>'cashier' then raise exception 'Financial/trainer compatibility role lost';end if;
 if has_function_privilege('authenticated','private.suite_role_areas(text[])','execute') or has_function_privilege('anon','public.suite_users_request(uuid,jsonb)','execute') then raise exception 'Role internals publicly executable';end if;
end $$;
