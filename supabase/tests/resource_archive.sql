begin;
set local role service_role;
do $test$
declare
 trainer uuid; administrator uuid; team uuid; bus uuid:=gen_random_uuid();
 past_event uuid:=gen_random_uuid(); past_match uuid:=gen_random_uuid(); ongoing uuid:=gen_random_uuid(); future_event uuid:=gen_random_uuid(); cancelled uuid:=gen_random_uuid(); foreign_event uuid:=gen_random_uuid();
 game_id text:='archive-test-'||gen_random_uuid()::text;
 result jsonb; change jsonb; booking uuid;
begin
 -- Use existing authorization contexts without changing accounts, people or teams.
 -- Every inserted resource, game and reservation is isolated and rolled back.
 select a.user_id,tp.team_id into trainer,team from public.social_admins a
 join public.social_team_people tp on tp.person_id=a.person_id
 join private.trainer_profiles p on p.person_id=tp.person_id and p.active
 join public.social_teams t on t.id=tp.team_id and t.trainer_managed
 where a.role<>'admin' and a.is_active and not a.is_blocked and 'resources'=any(a.access_areas) and tp.staff_slot is not null limit 1;
 select user_id into administrator from public.social_admins where role='admin' and is_active and not is_blocked limit 1;
 if trainer is null or administrator is null then raise exception 'Test requires an active trainer with a team and an active system administrator.';end if;
 insert into private.club_resources(id,slug,name,origin_address,origin_lon,origin_lat) values(bus,'archive-test-'||bus::text,'Archivtestbus','Test',8.9,47.7);
 insert into private.resource_matches(id,team_id,source_match_id,kickoff_at,home_team,away_team,status,is_home,source_url,match_minutes)
 values(game_id,team,'archive-test',now()-interval '10 days'+interval '30 minutes','Gast','Archivtest D1','scheduled',false,'https://example.org',70);
 insert into private.resource_bookings(id,resource_id,booking_kind,event,starts_at,ends_at,created_by,created_by_name) values
 (past_event,bus,'event','{"title":"Vergangenes Event","category":"other","contact":"Test"}',now()-interval '5 days',now()-interval '5 days'+interval '1 hour',trainer,'Archiv Trainer'),
 (ongoing,bus,'event','{"title":"Laufende Fahrt","category":"other","contact":"Test"}',now()-interval '1 hour',now()+interval '1 hour',trainer,'Archiv Trainer'),
 (future_event,bus,'event','{"title":"Künftiges Event","category":"other","contact":"Test"}',now()+interval '90 days',now()+interval '90 days 1 hour',trainer,'Archiv Trainer'),
 (cancelled,bus,'event','{"title":"Freigegeben","category":"other","contact":"Test"}',now()-interval '30 days',now()-interval '30 days'+interval '1 hour',trainer,'Archiv Trainer'),
 (foreign_event,bus,'event','{"title":"Fremdes Event","category":"other","contact":"Test"}',now()+interval '100 days',now()+interval '100 days 1 hour',administrator,'Archiv Admin');
 update private.resource_bookings set cancelled_at=now(),cancelled_by=trainer where id=cancelled;
 insert into private.resource_bookings(id,resource_id,booking_kind,team_id,match_id,match_kickoff,starts_at,ends_at,created_by,created_by_name)
 values(past_match,bus,'match',team,game_id,now()-interval '10 days'+interval '30 minutes',now()-interval '10 days',now()-interval '10 days'+interval '2 hours',trainer,'Archiv Trainer');

 -- Both lists cover all months independently from the selected match calendar.
 result:=public.resource_request(trainer,'{"action":"list","month":"2000-01"}');
 foreach booking in array array[past_event,past_match,ongoing,future_event] loop
  if not exists(select 1 from jsonb_array_elements(result->'bookings') b where b->>'id'=booking::text) then raise exception 'ASSERT: reservation outside calendar month missing';end if;
 end loop;
 if exists(select 1 from jsonb_array_elements(result->'bookings') b where b->>'id'=cancelled::text) then raise exception 'ASSERT: released reservation shown';end if;
 foreach booking in array array[past_event,past_match] loop
  if not exists(select 1 from jsonb_array_elements(result->'bookings') b where b->>'id'=booking::text and (b->>'archived')::boolean and not (b->>'canManage')::boolean) then raise exception 'ASSERT: trainer can manage archived reservation';end if;
 end loop;
 foreach booking in array array[ongoing,future_event] loop
  if not exists(select 1 from jsonb_array_elements(result->'bookings') b where b->>'id'=booking::text and not (b->>'archived')::boolean and (b->>'canManage')::boolean) then raise exception 'ASSERT: ongoing/future own reservation locked';end if;
 end loop;
 if exists(select 1 from jsonb_array_elements(result->'bookings') b where b->>'id'=foreign_event::text and (b->>'canManage')::boolean) then raise exception 'ASSERT: foreign event manageable';end if;

 -- Direct API calls cannot bypass the archive restriction, even for the owner.
 change:=jsonb_build_object('action','reschedule','resourceId',bus,'bookingId',past_event,'startsAt',now()+interval '200 days','endsAt',now()+interval '200 days 1 hour','expectedStartsAt',now()-interval '5 days','expectedEndsAt',now()-interval '5 days'+interval '1 hour');
 result:=public.resource_request(trainer,change);if result->>'status' is distinct from '403' then raise exception 'ASSERT: trainer rescheduled archive: %',result;end if;
 foreach booking in array array[past_event,past_match] loop
  result:=public.resource_request(trainer,jsonb_build_object('action','cancel','resourceId',bus,'bookingId',booking));
  if result->>'status' is distinct from '403' then raise exception 'ASSERT: trainer released archive: %',result;end if;
  if exists(select 1 from private.resource_bookings where id=booking and cancelled_at is not null) then raise exception 'ASSERT: denied release mutated booking';end if;
 end loop;
 result:=public.resource_request(administrator,change);if result->>'status' is distinct from '409' then raise exception 'ASSERT: admin rescheduled archived history';end if;
 result:=public.resource_request(administrator,'{"action":"list","month":"2000-01"}');
 if not exists(select 1 from jsonb_array_elements(result->'bookings') b where b->>'id'=past_event::text and (b->>'canManage')::boolean) then raise exception 'ASSERT: admin cannot release archive';end if;
 foreach booking in array array[past_event,past_match] loop
  result:=public.resource_request(administrator,jsonb_build_object('action','cancel','resourceId',bus,'bookingId',booking));
  if result->>'ok' is distinct from 'true' then raise exception 'ASSERT: admin release denied: %',result;end if;
  if not exists(select 1 from private.resource_bookings where id=booking and cancelled_at is not null and cancelled_by=administrator) then raise exception 'ASSERT: admin release not recorded';end if;
 end loop;
 foreach booking in array array[ongoing,future_event] loop
  result:=public.resource_request(trainer,jsonb_build_object('action','cancel','resourceId',bus,'bookingId',booking));
  if result->>'ok' is distinct from 'true' then raise exception 'ASSERT: trainer cannot release current own reservation';end if;
 end loop;
 if has_function_privilege('anon','public.resource_request(uuid,jsonb)','execute') or has_function_privilege('authenticated','public.resource_request(uuid,jsonb)','execute') then raise exception 'ASSERT: direct client execution granted';end if;
end $test$;
select 'resource_archive: all checks passed; fixture changes rolled back' as result;
rollback;
