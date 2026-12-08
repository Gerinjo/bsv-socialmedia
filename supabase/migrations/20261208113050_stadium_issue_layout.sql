-- Layout and calendar data are private until included in a reviewed edition.
alter table public.editorial_issues add column stadium_layout jsonb, add column stadium_calendar jsonb;
alter table public.editorial_issues
  add constraint editorial_stadium_layout_object check (
    stadium_layout is null or (
      kind='stadium' and jsonb_typeof(stadium_layout)='object'
      and stadium_layout ?& array['order','hidden','eventForecastWeeks','eventLimit']
      and jsonb_typeof(stadium_layout->'order')='array'
      and jsonb_typeof(stadium_layout->'hidden')='array'
      and octet_length(stadium_layout::text)<=131072
    )
  ),
  add constraint editorial_stadium_calendar_object check (
    stadium_calendar is null or (
      kind='stadium' and jsonb_typeof(stadium_calendar)='object'
      and stadium_calendar ? 'events' and jsonb_typeof(stadium_calendar->'events')='array'
      and octet_length(stadium_calendar::text)<=262144
    )
  );

update public.editorial_issues set previewed_version=null
where kind='stadium' and previewed_version=version and published_version is distinct from version;

create function private.editorial_stadium_hidden(layout jsonb, element text) returns boolean
language sql immutable security invoker set search_path='' as $$
  select coalesce((layout->'hidden') ? element, false);
$$;
revoke all on function private.editorial_stadium_hidden(jsonb,text) from public,anon,authenticated;
grant execute on function private.editorial_stadium_hidden(jsonb,text) to service_role;

create or replace function private.editorial_snapshot(target uuid) returns jsonb language sql security invoker set search_path='' as $$
  select jsonb_build_object('schemaVersion',1,'brand',i.brand_settings,'id',i.id,'version',i.version,'title',i.title,'kind',i.kind,'publishes_on',i.publishes_on,'newsletter_settings',i.newsletter_settings,'newsletter_calendar',i.newsletter_calendar,'newsletter_selection',i.newsletter_selection,
    'stadium_layout',i.stadium_layout,
    'stadium_calendar',case when private.editorial_stadium_hidden(i.stadium_layout,'block:calendar') then null else i.stadium_calendar end,
    'cover_settings',case when i.cover_settings is null then null else jsonb_set(i.cover_settings,'{articles}',coalesce((
      select jsonb_agg(c.value) from jsonb_array_elements(coalesce(i.cover_settings->'articles','[]'::jsonb)) c
      where exists(select 1 from public.editorial_articles ca where ca.issue_id=i.id and ca.id::text=c.value->>'id'
        and not private.editorial_stadium_hidden(i.stadium_layout,'article:'||ca.id::text)
        and ca.kind<>'sports' and ca.status<>'waived' and btrim(ca.body)<>'' and (ca.kind<>'coach' or ca.status='ready'))
    ),'[]'::jsonb)) end,'advertising',case when private.editorial_stadium_hidden(i.stadium_layout,'block:sponsors') then null else i.advertising end,'cover_path',i.cover_path,'cover_alt',i.cover_alt,'cover_credit',i.cover_credit,
    'coverMatches',coalesce((select jsonb_agg(jsonb_build_object(
      'team',case split_part(t.slug,'-',1) when 'herren' then 'Herren' else 'Frauen' end || ' ' ||
        case split_part(t.slug,'-',2) when '1' then 'I' when '2' then 'II' else split_part(t.slug,'-',2) end,
      'articleId',a.id,'date',m.value->>'date','time',nullif(m.value->>'time',''),
      'home',m.value->>'home','away',m.value->>'away',
      'state',case when m.value is not null then 'scheduled' when a.source_snapshot->>'fetchedAt' is not null then 'unavailable' else 'pending' end
    ) order by t.sort_order,t.slug)
      from public.social_teams t
      left join lateral (select sa.id,sa.source_snapshot from public.editorial_articles sa
        where sa.issue_id=i.id and sa.team_id=t.id and sa.kind='sports' order by sa.position,sa.created_at limit 1) a on true
      left join lateral (select value from jsonb_array_elements(coalesce(a.source_snapshot->'upcoming','[]'::jsonb))
        where value->>'scheduled'='true' and coalesce(value->>'finished','false')<>'true'
          and value->>'date'>=i.publishes_on::text
        order by value->>'date',coalesce(value->>'time','') limit 1) m on true
      where (t.active or t.slug ~ '^(herren|frauen)-[12]$') and t.slug ~ '^(herren|frauen)-[1-9][0-9]*$'
        and not private.editorial_stadium_hidden(i.stadium_layout,'article:'||a.id::text)), '[]'::jsonb),
    'articles',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'body',a.body,'author',a.author,'kind',a.kind,'status',a.status,'automatic_sports',a.automatic_sports,'team_photo',case when a.kind='sports' and a.source_snapshot#>>'{teamPhoto,photo_path}' is not null then jsonb_build_object('photo_path',a.source_snapshot#>>'{teamPhoto,photo_path}','alt',a.source_snapshot#>>'{teamPhoto,alt}') else null end,'department_group',(select d.audience_group from public.social_post_audiences d where d.id=a.department_id),'team_slug',(select t.slug from public.social_teams t where t.id=a.team_id),'galleries',a.gallery_groups,'people',coalesce((select jsonb_agg(jsonb_build_object('name',p->>'name','role',p->>'role','photo_path',p->>'photo_path')) from jsonb_array_elements(a.people_snapshot) p),'[]'::jsonb),'event',a.event_snapshot-array['description','source_id']) order by a.position,a.created_at) from public.editorial_articles a where a.issue_id=i.id and not private.editorial_stadium_hidden(i.stadium_layout,'article:'||a.id::text) and a.status<>'waived' and (a.kind<>'coach' or (a.status='ready' and btrim(a.body)<>''))),'[]'::jsonb))
  from public.editorial_issues i where i.id=target;
$$;

revoke all on function private.editorial_snapshot(uuid) from public,anon,authenticated;
grant execute on function private.editorial_snapshot(uuid) to service_role;

-- Keep only visible material in the newly published version.
create or replace function public.publish_editorial_issue(target uuid, expected_version integer, actor uuid)
returns public.editorial_issues language plpgsql security invoker set search_path='' as $$
declare i public.editorial_issues; frozen jsonb;
begin
  select * into strict i from public.editorial_issues where id=target for update;
  if i.kind<>'stadium' then raise exception 'Diese Aktion ist nur für Stadionhefte verfügbar.'; end if;
  if i.version is distinct from expected_version then raise exception 'Die Ausgabe wurde geändert. Bitte erneut prüfen.'; end if;
  if i.published_version=i.version then return i; end if;
  if i.cover_path is null then raise exception 'Bitte zuerst ein Titelbild hochladen.'; end if;
  if exists(select 1 from public.editorial_articles a where a.issue_id=target and a.automatic_sports
    and not private.editorial_stadium_hidden(i.stadium_layout,'article:'||a.id::text) and (a.status<>'ready' or btrim(a.body)='')) then
    raise exception 'Bitte die sichtbaren Sportdaten aktualisieren. Eine manuelle Freigabe ist nicht erforderlich.';
  end if;
  if exists(select 1 from public.editorial_articles a where a.issue_id=target and not (a.kind='coach' and a.status='waived')
    and not private.editorial_stadium_hidden(i.stadium_layout,'article:'||a.id::text) and (a.status<>'ready' or btrim(a.body)='')) then
    raise exception 'Bitte die sichtbaren Beiträge freigeben, ausblenden oder bei Trainergrußworten bewusst Verzicht auswählen.';
  end if;
  if i.previewed_version is distinct from i.version then raise exception 'Bitte zuerst die aktuelle Heftvorschau öffnen.'; end if;
  frozen:=private.editorial_snapshot(target)||jsonb_build_object('published_at',now());
  if jsonb_array_length(frozen->'articles')=0 and coalesce(jsonb_array_length(frozen#>'{stadium_calendar,events}'),0)=0
    and not exists(select 1 from public.editorial_articles a where a.issue_id=target and a.kind='coach' and a.status='waived'
      and not private.editorial_stadium_hidden(i.stadium_layout,'article:'||a.id::text)) then
    raise exception 'Bitte mindestens einen sichtbaren Beitrag oder Termin ins Heft aufnehmen.';
  end if;
  insert into public.editorial_publications(issue_id,issue_version,snapshot,published_by) values(target,i.version,frozen,actor);
  update public.editorial_issues set published_version=i.version,published_at=now() where id=target returning * into i;
  return i;
end $$;

-- The issue lock serializes deletion with publish. Media can be shared elsewhere.
create function public.delete_editorial_stadium(target uuid, expected_version integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare i public.editorial_issues;
begin
  select * into strict i from public.editorial_issues where id=target for update;
  if i.kind<>'stadium' then raise exception 'Diese Aktion ist nur für Stadionhefte verfügbar.'; end if;
  if i.version is distinct from expected_version then
    raise exception 'Die Ausgabe wurde zwischenzeitlich geändert. Bitte neu laden.';
  end if;
  delete from public.editorial_publications where issue_id=target;
  delete from public.editorial_issues where id=target;
  return jsonb_build_object('removed',true);
end $$;
revoke all on function public.delete_editorial_stadium(uuid,integer) from public,anon,authenticated;
grant execute on function public.delete_editorial_stadium(uuid,integer) to service_role;
