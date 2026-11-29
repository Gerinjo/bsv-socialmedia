begin;
set local role service_role;
do $$
declare i public.editorial_issues; n integer; frozen jsonb;
begin
 select * into i from public.create_editorial_issue(
  '{"title":"Calendar test","kind":"newsletter","starts_on":"2026-11-01","closes_on":"2026-11-20","publishes_on":"2026-11-29"}',
  '[{"title":"Grußwort","kind":"free","position":0}]','00000000-0000-0000-0000-000000000001');
 update public.editorial_articles set body='Willkommen' where issue_id=i.id;
 update public.editorial_articles set status='ready' where issue_id=i.id;
 select version into n from public.editorial_issues where id=i.id;
 update public.editorial_issues set newsletter_calendar='{"complete":true,"events":[{"title":"Vereinstermin","date":"2026-12-12"}]}' where id=i.id;
 select * into i from public.editorial_issues where id=i.id;
 if i.version<>n+1 then raise exception 'ASSERT: calendar change must increment issue version';end if;
 frozen:=public.preview_editorial_issue(i.id,i.version);
 if frozen#>>'{newsletter_calendar,events,0,title}' is distinct from 'Vereinstermin' then raise exception 'ASSERT: calendar missing in preview';end if;
 perform public.manage_editorial_newsletter(i.id,i.version,'complete');
 update public.editorial_issues set newsletter_calendar='{"events":[]}' where id=i.id;
 if (select snapshot#>>'{newsletter_calendar,events,0,title}' from public.editorial_publications where issue_id=i.id and issue_version=i.version) is distinct from 'Vereinstermin' then raise exception 'ASSERT: published calendar changed';end if;
 begin
  update public.editorial_issues set newsletter_calendar='[]' where id=i.id;
  raise exception 'ASSERT: malformed calendar accepted';
 exception when check_violation then null;end;
 if has_table_privilege('anon','public.editorial_issues','select') or has_table_privilege('authenticated','public.editorial_issues','update') then raise exception 'ASSERT: private issue privileges changed';end if;
 if has_function_privilege('anon','private.editorial_snapshot(uuid)','execute') or has_function_privilege('authenticated','private.editorial_snapshot(uuid)','execute') then raise exception 'ASSERT: public snapshot access';end if;
end $$;
rollback;
