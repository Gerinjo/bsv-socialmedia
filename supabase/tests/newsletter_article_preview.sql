begin;
set local role service_role;
do $$
declare
  actor uuid := '00000000-0000-4000-8000-000000000001';
  source uuid := gen_random_uuid();
  target uuid := gen_random_uuid();
  article uuid := gen_random_uuid();
  revision integer;
  preview jsonb;
begin
  insert into public.editorial_issues(id,title,kind,starts_on,closes_on,publishes_on,created_by)
  values(source,'Heft','stadium',current_date,current_date,current_date,actor),
        (target,'Newsletter','newsletter',current_date,current_date,current_date,actor);
  insert into public.editorial_publications(issue_id,issue_version,snapshot,published_by)
  values(source,1,'{"kind":"stadium","articles":[{"id":"import","body":"Vollständiger Bericht","body_format":[[0,13,"b"]],"galleries":[{"id":"spiel","cover_id":"zweites","images":[{"id":"erstes"},{"id":"zweites"}]}]}]}',actor),
        (source,2,'{"kind":"stadium","articles":[{"id":"import","body":"Spätere Fassung"}]}',actor);
  update public.editorial_issues set newsletter_selection=jsonb_build_object('issue_id',source,'issue_version',1,
    'articles','[{"id":"import","title":"Artikel","subtitle":"Eigene Zeile","excerpt":"Kurz…"}]'::jsonb) where id=target;
  insert into public.editorial_articles(id,issue_id,title,kind,body,status,updated_by)
  values(article,target,'Bericht','free','Unser Spiel','draft',actor);
  update public.editorial_articles set status='ready',approved_at=now(),approved_by=actor where id=article;
  select version into revision from public.editorial_issues where id=target;
  perform public.preview_editorial_issue(target,revision);
  update public.editorial_articles set subtitle='Vorfreude' where id=article;
  if not exists (select from public.editorial_articles where id=article and status='review' and approved_at is null and approved_by is null)
     or not exists (select from public.editorial_issues where id=target and version>revision and previewed_version is distinct from version)
  then raise exception 'Changing a subtitle must invalidate approval and preview'; end if;
  select version into revision from public.editorial_issues where id=target;
  update public.editorial_articles set status='ready',approved_at=now(),approved_by=actor where id=article;
  update public.editorial_articles set body_format='[[0,5,"iu"]]' where id=article;
  if not exists (select from public.editorial_articles where id=article and status='review' and approved_at is null and approved_by is null)
  then raise exception 'Changing format must invalidate approval'; end if;
  select version into revision from public.editorial_issues where id=target;
  preview := public.preview_editorial_issue(target,revision);
  if preview is distinct from private.newsletter_delivery_snapshot(target)
     or preview#>'{articles,0,body_format}' is distinct from '[[0,5,"iu"]]'::jsonb
     or preview#>'{newsletter_selection,articles,0,body_format}' is distinct from '[[0,13,"b"]]'::jsonb
     or preview#>>'{articles,0,subtitle}' is distinct from 'Vorfreude'
     or preview#>>'{newsletter_selection,articles,0,subtitle}' is distinct from 'Eigene Zeile'
     or preview#>>'{newsletter_selection,articles,0,body}' is distinct from 'Vollständiger Bericht'
     or preview#>>'{newsletter_selection,articles,0,galleries,0,cover_id}' is distinct from 'zweites'
  then raise exception 'Incorrect preview or delivery snapshot'; end if;
end $$;
rollback;
