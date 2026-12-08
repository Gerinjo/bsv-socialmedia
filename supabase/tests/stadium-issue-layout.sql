begin;
create function pg_temp.expect_layout(value boolean,message text) returns void language plpgsql as $$
begin
  if value is distinct from true then raise exception 'Assertion failed: %',message;end if;
end $$;

select pg_temp.expect_layout(not has_function_privilege('anon','public.delete_editorial_stadium(uuid,integer)','execute'),'public callers cannot delete');
select pg_temp.expect_layout(not has_function_privilege('authenticated','public.delete_editorial_stadium(uuid,integer)','execute'),'account holders must use the authorized editorial API');

insert into public.editorial_issues(id,title,kind,publishes_on,cover_path,cover_settings,stadium_layout,stadium_calendar,advertising)
values('00000000-0000-4000-8000-000000000051','Layout fixture','stadium','2026-12-08','test-cover',
  '{"articles":[{"id":"00000000-0000-4000-8000-000000000052","alias":"Cover story"},{"id":"00000000-0000-4000-8000-000000000053","alias":"Hidden item"}]}',
  '{"order":["article:00000000-0000-4000-8000-000000000052","block:calendar"],"hidden":["article:00000000-0000-4000-8000-000000000053","article:00000000-0000-4000-8000-000000000054","block:sponsors"],"eventForecastWeeks":4,"eventLimit":4}',
  '{"events":[{"title":"Vereinsversammlung","date":"2026-12-10"}]}','{"ads":[{"name":"Hidden ad"}]}');
insert into public.editorial_issues(id,title,kind,publishes_on) values('00000000-0000-4000-8000-000000000055','Unrelated newsletter','newsletter','2026-12-08');
insert into public.editorial_articles(id,issue_id,title,body,kind,status,automatic_sports) values
  ('00000000-0000-4000-8000-000000000052','00000000-0000-4000-8000-000000000051','Visible item','Welcome','free','ready',false),
  ('00000000-0000-4000-8000-000000000053','00000000-0000-4000-8000-000000000051','Hidden item','Private draft','free','draft',false),
  ('00000000-0000-4000-8000-000000000054','00000000-0000-4000-8000-000000000051','Hidden sport','','sports','draft',true);
insert into public.editorial_article_revisions values('00000000-0000-4000-8000-000000000053');

set local role service_role;
select pg_temp.expect_layout(jsonb_array_length(snapshot->'articles')=1 and snapshot#>>'{articles,0,title}'='Visible item'
    and jsonb_array_length(snapshot#>'{cover_settings,articles}')=1 and snapshot#>>'{stadium_calendar,events,0,title}'='Vereinsversammlung'
    and snapshot->'advertising'='null'::jsonb,'only visible material reaches private preview')
from (select public.preview_editorial_issue(id,version) snapshot from public.editorial_issues where id='00000000-0000-4000-8000-000000000051') s;
select (public.publish_editorial_issue(id,version,'00000000-0000-4000-8000-000000000020')).published_version
from public.editorial_issues where id='00000000-0000-4000-8000-000000000051';
update public.editorial_issues set stadium_layout=jsonb_set(stadium_layout,'{hidden}','[]') where id='00000000-0000-4000-8000-000000000051';
select pg_temp.expect_layout(version>published_version and previewed_version<>version,'showing a hidden block invalidates approval') from public.editorial_issues where id='00000000-0000-4000-8000-000000000051';
select pg_temp.expect_layout(snapshot::text not like '%Private draft%' and snapshot::text not like '%Hidden ad%', 'draft changes do not rewrite the public edition')
from public.editorial_publications where issue_id='00000000-0000-4000-8000-000000000051';

do $$begin
  perform public.delete_editorial_stadium('00000000-0000-4000-8000-000000000051',1);
  raise exception 'stale delete unexpectedly succeeded';
exception when others then
  if sqlerrm not like '%zwischenzeitlich%' then raise; end if;
end $$;
do $$begin
  perform public.delete_editorial_stadium('00000000-0000-4000-8000-000000000055',1);
  raise exception 'stadium RPC deleted a newsletter';
exception when others then
  if sqlerrm not like '%nur für Stadionhefte%' then raise; end if;
end $$;
select public.delete_editorial_stadium(id,version) from public.editorial_issues where id='00000000-0000-4000-8000-000000000051';
select pg_temp.expect_layout(not exists(select 1 from public.editorial_publications where issue_id='00000000-0000-4000-8000-000000000051')
  and not exists(select 1 from public.editorial_articles where issue_id='00000000-0000-4000-8000-000000000051')
  and not exists(select 1 from public.editorial_article_revisions where article_id='00000000-0000-4000-8000-000000000053')
  and exists(select 1 from public.editorial_issues where id='00000000-0000-4000-8000-000000000055'), 'deletion removes the edition, public snapshot, articles and revisions only');
reset role;
rollback;
