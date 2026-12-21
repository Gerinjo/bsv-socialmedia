-- Changing a subtitle invalidates approval just like changing the title.
alter table public.editorial_articles add column subtitle text not null default ''
  check (char_length(subtitle)<=240 and subtitle !~ '[[:cntrl:]]');

create or replace function private.editorial_version() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_table_name='editorial_issues' then
    if (to_jsonb(new)-array['version','updated_at','previewed_version','published_at','published_version']) is distinct from (to_jsonb(old)-array['version','updated_at','previewed_version','published_at','published_version']) then
      new.version:=old.version+1;
    elsif new.version<>old.version then
      new.version:=old.version+1;
    end if;
  else
    new.version:=old.version+1;
    if (new.title,new.subtitle,new.body,new.author,new.department_id,new.event_snapshot,new.people_snapshot,new.gallery_groups,new.source_snapshot->'teamPhoto') is distinct from (old.title,old.subtitle,old.body,old.author,old.department_id,old.event_snapshot,old.people_snapshot,old.gallery_groups,old.source_snapshot->'teamPhoto') then
      new.status:=case when btrim(new.body)='' then 'draft' else 'review' end;
      new.approved_by:=null;new.approved_at:=null;
    end if;
    if new.status<>'ready' then new.approved_by:=null;new.approved_at:=null;end if;
  end if;
  new.updated_at:=clock_timestamp();
  return new;
end $$;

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
    'articles',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'subtitle',a.subtitle,'body',a.body,'author',a.author,'kind',a.kind,'status',a.status,'automatic_sports',a.automatic_sports,'team_photo',case when a.kind='sports' and a.source_snapshot#>>'{teamPhoto,photo_path}' is not null then jsonb_build_object('photo_path',a.source_snapshot#>>'{teamPhoto,photo_path}','alt',a.source_snapshot#>>'{teamPhoto,alt}') else null end,'department_group',(select d.audience_group from public.social_post_audiences d where d.id=a.department_id),'team_slug',(select t.slug from public.social_teams t where t.id=a.team_id),'galleries',a.gallery_groups,'people',coalesce((select jsonb_agg(jsonb_build_object('name',p->>'name','role',p->>'role','photo_path',p->>'photo_path')) from jsonb_array_elements(a.people_snapshot) p),'[]'::jsonb),'event',a.event_snapshot-array['description','source_id']) order by a.position,a.created_at) from public.editorial_articles a where a.issue_id=i.id and not private.editorial_stadium_hidden(i.stadium_layout,'article:'||a.id::text) and a.status<>'waived' and (a.kind<>'coach' or (a.status='ready' and btrim(a.body)<>''))),'[]'::jsonb))
  from public.editorial_issues i where i.id=target;
$$;

-- Keep full bodies and original groups in the reviewed version, not in the
-- size-limited selection. Resolve only articles from the pinned publication.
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
    select coalesce(jsonb_agg(a.value
      || case when full_article.value is null then '{}'::jsonb
              else jsonb_build_object('body',full_article.value->>'body',
                                      'galleries',coalesce(full_article.value->'galleries','[]'::jsonb)) end
      order by a.ordinality),'[]'::jsonb) into imported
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

-- Preview and delivery must resolve the same visible articles and images.
create or replace function public.preview_editorial_issue(target uuid,expected_version integer) returns jsonb language plpgsql security invoker set search_path='' as $$
declare i public.editorial_issues;
begin
  select * into strict i from public.editorial_issues where id=target for update;
  if i.version<>expected_version then raise exception 'Die Ausgabe wurde geändert. Bitte neu laden und die aktuelle Fassung ansehen.'; end if;
  if i.kind='stadium' and (i.advertising is null or i.advertising->>'issueDate' is distinct from i.publishes_on::text) then raise exception 'Bitte zuerst den Anzeigenstand für das Heftdatum laden.'; end if;
  update public.editorial_issues set previewed_version=i.version where id=target;
  if i.kind='newsletter' then return private.newsletter_delivery_snapshot(target); end if;
  return private.editorial_snapshot(target);
end $$;
