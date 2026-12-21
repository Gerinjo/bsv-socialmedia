#!/usr/bin/env node
// All SQL below runs only in a disposable PostgreSQL container. No provider calls.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {NEWSLETTER_EDITORS} from '../src/newsletter-recipients.mjs';
const exec=promisify(execFile),name=`bsv-newsletter-test-${process.pid}`;
const root=new URL('../',import.meta.url);
const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
const sql=q=>new Promise((resolve,reject)=>{const c=execFile('docker',['exec','-i',name,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres'],{maxBuffer:2**20},(error,out,err)=>error?reject(new Error(err)):resolve(out.trim()));c.stdin.end(q);});
const actor='00000000-0000-4000-8000-000000000001',issue='00000000-0000-4000-8000-000000000002';
const mail={from:'BSV <info@bsvnordstern.de>',subject:'Approved',html:'<p>Approved</p>',text:'Approved'};
const legacyExtra=['Ole.Schmal@bsvnordstern.de','david-mohr240297@web.de','Julian.Kemmer@bsvnordstern.de'];
const request=(action,extra={})=>sql(`set role service_role;select public.newsletter_delivery_request('${actor}',${quote(JSON.stringify({action,issueId:issue,version:1,expectedAdditionalRecipients:legacyExtra,...extra}))}::jsonb);`).then(JSON.parse);
try{
 await exec('docker',['run','--rm','-d','--name',name,'-e','POSTGRES_PASSWORD=isolated-test-only','postgres:17-alpine']);
 for(let n=0;;n++){try{await exec('docker',['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres']);break;}catch{if(n===40)throw new Error('Testdatenbank startet nicht');await delay(300);}}
 await sql(`create role anon;create role authenticated;create role service_role bypassrls;create schema private;create schema auth;create schema cron;
 create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
 create table auth.users(id uuid primary key);insert into auth.users values('${actor}');
 create table public.social_admins(user_id uuid,role text,is_active boolean,is_blocked boolean,access_areas text[]);
 insert into public.social_admins values('${actor}','sm-team',true,false,array['editorial']);
 create table public.editorial_issues(id uuid primary key default gen_random_uuid(),title text,kind text,starts_on date,closes_on date,publishes_on date,created_by uuid,version int default 1,previewed_version int,published_version int,published_at timestamptz,newsletter_selection jsonb,newsletter_calendar jsonb,newsletter_settings jsonb,
   constraint editorial_newsletter_settings_object check (newsletter_settings is null or (kind='newsletter' and jsonb_typeof(newsletter_settings)='object' and octet_length(newsletter_settings::text)<=16384)));
 create table public.editorial_articles(id uuid primary key default gen_random_uuid(),issue_id uuid references public.editorial_issues(id) on delete cascade,kind text default 'free',status text,body text);
 create table public.editorial_article_revisions(article_id uuid references public.editorial_articles(id) on delete cascade,snapshot jsonb);
 create table public.editorial_publications(issue_id uuid references public.editorial_issues(id),issue_version int,snapshot jsonb,published_by uuid,published_at timestamptz default now(),unique(issue_id,issue_version));
 create function public.create_editorial_issue(issue jsonb,articles jsonb,actor uuid) returns public.editorial_issues language plpgsql as $$declare result public.editorial_issues;begin
 insert into public.editorial_issues(title,kind,starts_on,closes_on,publishes_on,created_by)
 values(issue->>'title',issue->>'kind',(issue->>'starts_on')::date,(issue->>'closes_on')::date,(issue->>'publishes_on')::date,actor) returning * into result;return result;end $$;
 create function private.editorial_snapshot(target uuid) returns jsonb language sql as $$select jsonb_build_object('id',i.id,'version',i.version,'title',i.title,'kind',i.kind,'newsletter_selection',i.newsletter_selection,'newsletter_settings',i.newsletter_settings,'newsletter_calendar',i.newsletter_calendar,'articles',coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.editorial_articles a where a.issue_id=i.id),'[]'::jsonb)) from public.editorial_issues i where i.id=target$$;
 grant usage on schema private to service_role;grant all on all tables in schema public to service_role;
 insert into public.editorial_issues(id,title,kind,publishes_on,previewed_version,created_by) values('${issue}','Newsletter','newsletter',current_date+2,1,'${actor}');
 insert into public.editorial_articles(issue_id,status,body) values('${issue}','ready','Approved');`);
 await sql(await readFile(new URL('supabase/migrations/20261119111901_newsletter_scheduled_delivery.sql',root),'utf8'));
 await sql('alter default privileges in schema public grant all on tables to service_role');
 await sql(await readFile(new URL('supabase/migrations/20261119114311_newsletter_send_now_log.sql',root),'utf8'));
 await sql(await readFile(new URL('supabase/migrations/20261119114745_newsletter_log_append_only.sql',root),'utf8'));
 await sql(await readFile(new URL('supabase/migrations/20261129124045_newsletter_delete_sent_editions.sql',root),'utf8'));
 const readingMigration=await readFile(new URL('supabase/migrations/20261030120411_newsletter_reading.sql',root),'utf8');
 await sql(readingMigration.slice(readingMigration.indexOf('-- Only the authenticated editorial API')));
 await sql(await readFile(new URL('supabase/migrations/20261208115936_newsletter_layout_visibility.sql',root),'utf8'));
 assert.equal(await sql('select count(*) from public.editorial_newsletter_deliveries'),'0');
 // Simulate an existing single-address approval and its append-only history.
 await request('approve',{confirmation:'FREIGABE',email:mail});
 await sql(await readFile(new URL('supabase/migrations/20261220174238_newsletter_test_recipients.sql',root),'utf8'));
 const extra=legacyExtra;
 assert.deepEqual((await request('prepare_now')).additional_recipients,[]);
 assert.equal(await sql('select additional_recipients from public.editorial_newsletter_delivery_events'),'{}');
 await request('cancel');
 const former=(await request('prepare')).additional_recipients;
 assert.equal(former[1],'David.Mohr@bsvnordstern.de');
 const prior=await request('approve',{confirmation:'FREIGABE',email:mail,expectedAdditionalRecipients:former});
 await request('cancel');
 await sql(await readFile(new URL('supabase/migrations/20261220175321_newsletter_test_address.sql',root),'utf8'));
 assert.equal(extra[1],'david-mohr240297@web.de');
 assert.deepEqual((await request('status')).delivery.additional_recipients,former);
 assert.deepEqual(JSON.parse(await sql(`select to_json(additional_recipients) from public.editorial_newsletter_delivery_events where delivery_id='${prior.delivery.id}' and status='scheduled'`)),former);
 await assert.rejects(request('approve',{confirmation:'FREIGABE',email:mail,expectedAdditionalRecipients:former}),/Testempfänger/);
 await assert.rejects(sql(`update public.editorial_newsletter_deliveries set status='scheduled' where id='${prior.delivery.id}'`),/check constraint/);
 assert.deepEqual((await request('prepare')).additional_recipients,extra);
 await assert.rejects(request('approve',{confirmation:'FREIGABE',email:mail,expectedAdditionalRecipients:undefined}),/Testempfänger/);
 await assert.rejects(sql(`update public.editorial_newsletter_deliveries set additional_recipients=array['outside@example.org']`),/check constraint/);
 assert.equal(await sql(`select (public.create_editorial_issue('{"title":"New","kind":"newsletter","starts_on":"2030-01-01","closes_on":"2030-01-02","publishes_on":"2030-01-03","newsletter_send_time":"09:30"}','[]','${actor}')).newsletter_send_time`),'09:30:00');
 await assert.rejects(sql(`set role anon;select public.newsletter_delivery_worker('{"action":"claim"}')`),/permission denied/);
 await assert.rejects(request('approve',{confirmation:'freigabe',email:mail}),/FREIGABE/);
 await assert.rejects(request('approve',{confirmation:'FREIGABE',email:{...mail,bcc:['bad@example.com']}}),/Versandfassung/);
 await sql(`update public.editorial_issues set previewed_version=null where id='${issue}'`);
 await assert.rejects(request('prepare'),/Vorschau/);
 await sql(`update public.editorial_issues set previewed_version=1,publishes_on=current_date-1 where id='${issue}'`);
 await assert.rejects(request('prepare'),/Vergangenheit/);
 await sql(`update public.editorial_issues set publishes_on='2030-07-15',newsletter_send_time='09:30' where id='${issue}'`);
 assert.equal((await request('prepare')).scheduledAt,'2030-07-15T07:30:00+00:00');
 await sql(`update public.editorial_issues set publishes_on='2030-01-15' where id='${issue}'`);
 assert.equal((await request('prepare')).scheduledAt,'2030-01-15T08:30:00+00:00');
 await sql(`update public.editorial_issues set publishes_on='2030-03-31',newsletter_send_time='02:30' where id='${issue}'`);
 await assert.rejects(request('prepare'),/Zeitumstellung/);
 await sql(`update public.editorial_issues set publishes_on=current_date+2,newsletter_send_time='18:00' where id='${issue}'`);
 const draft='00000000-0000-4000-8000-000000000011',event='00000000-0000-4000-8000-000000000012',visible='00000000-0000-4000-8000-000000000013';
 await sql(`update public.editorial_articles set id='${visible}' where issue_id='${issue}';
 insert into public.editorial_articles(id,issue_id,kind,status,body) values('${draft}','${issue}','free','draft','Private draft'),('${event}','${issue}','event','draft','Private event');
 update public.editorial_issues set newsletter_settings='{"layoutHidden":["own:${draft}","block:announcements","stadium:imported"]}',newsletter_calendar='{"events":[{"title":"Calendar test"}]}',newsletter_selection='{"issue_id":"00000000-0000-4000-8000-000000000014","issue_version":1,"articles":[{"id":"imported","kind":"free","excerpt":"Hidden import"}]}' where id='${issue}'`);
 const hidden=(await request('prepare')).snapshot;
 assert.deepEqual(hidden.articles.map(a=>a.id),[visible]);
 assert.deepEqual(hidden.newsletter_selection.articles,[]);
 assert.equal(hidden.newsletter_calendar,null);
 await sql(`update public.editorial_issues set newsletter_settings=jsonb_set(newsletter_settings,'{layoutHidden}',(newsletter_settings->'layoutHidden') || '"own:${visible}"'::jsonb) where id='${issue}'`);
 await assert.rejects(request('prepare'),/mindestens einen sichtbaren Newsletter-Beitrag/);
 await sql(`update public.editorial_issues set newsletter_settings=jsonb_set(newsletter_settings,'{layoutHidden}',(newsletter_settings->'layoutHidden') - 'own:${visible}' - 'own:${draft}') where id='${issue}'`);
 await assert.rejects(request('prepare'),/sichtbaren Newsletter-Beiträge/);
 await sql(`update public.editorial_issues set newsletter_settings=jsonb_set(newsletter_settings,'{layoutHidden}',(newsletter_settings->'layoutHidden') || '"own:${draft}"'::jsonb) where id='${issue}'`);
 const first=await request('approve',{confirmation:'FREIGABE',email:mail});assert.equal(first.delivery.status,'scheduled');assert.equal(first.delivery.recipient,'jerome.ernsberger@gmail.com');
 assert.deepEqual(first.delivery.additional_recipients,extra);
 assert.equal(await sql(`select public.newsletter_delivery_worker('{"action":"claim"}')`),'');
 await assert.rejects(request('approve',{confirmation:'FREIGABE',email:mail}),/bereits/);
 await request('cancel');
 const second=await request('approve',{confirmation:'FREIGABE',email:mail});assert.notEqual(second.delivery.id,first.delivery.id);
 await sql(`update public.editorial_issues set version=2 where id='${issue}'`);
 assert.equal(await sql('select status from public.editorial_newsletter_deliveries'),'cancelled');
 await assert.rejects(request('approve',{version:2,confirmation:'FREIGABE',email:mail}),/Vorschau/);
 await sql(`update public.editorial_issues set previewed_version=2 where id='${issue}'`);
 await request('approve',{version:2,confirmation:'FREIGABE',email:mail});
 await sql(`update public.editorial_newsletter_deliveries set scheduled_at=now()-interval '1 minute'`);
 const claims=await Promise.all([sql(`select public.newsletter_delivery_worker('{"action":"claim"}')`),sql(`select public.newsletter_delivery_worker('{"action":"claim"}')`)]);
 assert.equal(claims.filter(Boolean).length,1);const claimed=JSON.parse(claims.find(Boolean));
 assert.deepEqual(claimed.additional_recipients,extra);
 assert.equal(await sql('select count(*) from public.editorial_publications'),'1');
 const publication=JSON.parse(await sql(`select snapshot from public.editorial_publications where issue_id='${issue}'`));
 assert.deepEqual(publication.articles.map(a=>a.id),[visible]);
 assert.deepEqual(publication.newsletter_selection.articles,[]);
 await assert.rejects(sql(`update public.editorial_issues set version=3 where id='${issue}'`),/bereits gestartet/);
 await assert.rejects(request('cancel',{version:2}),/nicht mehr/);
 await assert.rejects(sql(`select public.newsletter_delivery_worker(${quote(JSON.stringify({action:'sent',id:claimed.id,leaseId:'00000000-0000-4000-8000-000000000099',providerId:'provider'}))})`),/Veralteter/);
 await sql(`select public.newsletter_delivery_worker(${quote(JSON.stringify({action:'failed',id:claimed.id,leaseId:claimed.lease_id}))})`);
 await sql(`update public.editorial_newsletter_deliveries set next_attempt_at=now()-interval '1 minute'`);
 const retry=JSON.parse(await sql(`select public.newsletter_delivery_worker('{"action":"claim"}')`));assert.equal(retry.id,claimed.id);assert.notEqual(retry.lease_id,claimed.lease_id);
 assert.deepEqual(retry.additional_recipients,extra);
 await sql(`select public.newsletter_delivery_worker(${quote(JSON.stringify({action:'sent',id:retry.id,leaseId:retry.lease_id,providerId:'provider'}))})`);
 assert.equal(await sql('select status from public.editorial_newsletter_deliveries'),'sent');assert.equal(await sql(`select published_version from public.editorial_issues where id='${issue}'`),'2');
 assert.equal(await sql(`select public.newsletter_delivery_worker('{"action":"claim"}')`),'');
 await assert.rejects(request('approve',{version:2,confirmation:'FREIGABE',email:mail}),/bereits/);
 // An ambiguous provider response is never retried after its idempotency window.
 await sql(`update public.editorial_newsletter_deliveries set status='retry',first_attempt_at=now()-interval '24 hours',next_attempt_at=now()-interval '1 minute'`);
 assert.equal(await sql(`select public.newsletter_delivery_worker('{"action":"claim"}')`),'');assert.equal(await sql('select status from public.editorial_newsletter_deliveries'),'needs_review');
 // Immediate sending accepts past planning dates but still requires the current approved preview.
 const instant='00000000-0000-4000-8000-000000000003',other='00000000-0000-4000-8000-000000000004';
 await sql(`insert into public.editorial_issues(id,title,kind,publishes_on,previewed_version,created_by) values('${instant}','Immediate','newsletter',current_date-1,1,'${actor}'),('${other}','Other','newsletter',current_date+2,1,'${actor}');insert into public.editorial_articles(issue_id,status,body) values('${instant}','ready','Approved'),('${other}','ready','Approved');`);
 await assert.rejects(request('send_now',{issueId:instant,confirmation:'FREIGABE',email:mail}),/VERSENDEN/);
 await assert.rejects(request('send_now',{issueId:instant,confirmation:'versenden',email:mail}),/VERSENDEN/);
 const immediate=await request('send_now',{issueId:instant,confirmation:'VERSENDEN',email:mail});
 assert.equal(immediate.delivery.send_mode,'immediate');assert.equal(immediate.delivery.status,'scheduled');
 const unrelated=await request('approve',{issueId:other,confirmation:'FREIGABE',email:mail});
 const originalId=unrelated.delivery.id;
 assert.equal((await request('prepare_now',{issueId:other})).reuseDelivery,true);
 const moved=await request('send_now',{issueId:other,confirmation:'VERSENDEN',email:{...mail,html:'must not replace the frozen edition'}});
 assert.equal(moved.delivery.id,originalId);assert.equal(moved.delivery.send_mode,'immediate');
 assert.deepEqual(moved.delivery.additional_recipients,extra);
 assert.equal(await sql(`select email->>'html' from public.editorial_newsletter_deliveries where id='${originalId}'`),mail.html);
 const targetClaim=JSON.parse(await sql(`select public.newsletter_delivery_worker('${JSON.stringify({action:'claim',id:immediate.delivery.id})}')`));
 assert.equal(targetClaim.id,immediate.delivery.id);assert.equal(await sql(`select status from public.editorial_newsletter_deliveries where id='${originalId}'`),'scheduled');
 await sql(`select public.newsletter_delivery_worker(${quote(JSON.stringify({action:'sent',id:targetClaim.id,leaseId:targetClaim.lease_id,providerId:'resend-test-id'}))})`);
 const log=JSON.parse(await sql(`select jsonb_agg(to_jsonb(e) order by created_at) from public.editorial_newsletter_delivery_events e where issue_id='${instant}'`));
 assert.deepEqual(log.map(e=>e.status),['scheduled','processing','sent']);assert.equal(log.at(-1).recipient,'jerome.ernsberger@gmail.com');assert.equal(log.at(-1).provider_id,'resend-test-id');assert.equal(log.at(-1).send_mode,'immediate');
 for(const event of log)assert.deepEqual(event.additional_recipients,extra);
 await assert.rejects(request('send_now',{issueId:instant,confirmation:'VERSENDEN',email:mail}),/bereits/);
 await assert.rejects(sql(`set role service_role;delete from public.editorial_newsletter_delivery_events`),/permission denied/);
 await assert.rejects(sql(`set role anon;select * from public.editorial_newsletter_delivery_events`),/permission denied/);
 // A completed delivery must not permanently lock its edition in the archive.
 // Use the production article cascade trigger as well as the real delete RPC.
 const publicationMigration=await readFile(new URL('supabase/migrations/20260920193329_editorial_publication_workflow.sql',root),'utf8');
 await sql(publicationMigration.slice(publicationMigration.indexOf('create function private.editorial_touch_issue()'),publicationMigration.indexOf('create function private.editorial_snapshot(')));
 await sql(`insert into public.editorial_article_revisions(article_id,snapshot) select id,'{}' from public.editorial_articles where issue_id='${instant}'`);
 const remove=(id,version=1)=>sql(`set role service_role;select public.manage_editorial_newsletter('${id}',${version},'delete')`).then(JSON.parse);
 await assert.rejects(remove(instant,0),/zwischenzeitlich geändert/);
 assert.equal((await remove(instant)).removed,true);
 for(const table of ['editorial_issues','editorial_articles','editorial_publications','editorial_newsletter_deliveries','editorial_newsletter_delivery_events']){
  const key=table==='editorial_issues'?'id':'issue_id';
  assert.equal(await sql(`select count(*) from public.${table} where ${key}='${instant}'`),'0',`${table} retained sent newsletter data`);
 }
 assert.equal(await sql('select count(*) from public.editorial_article_revisions'),'0');
 assert.equal(await sql(`select status from public.editorial_newsletter_deliveries where id='${originalId}'`),'scheduled','unrelated delivery was affected');
 for(const status of ['processing','retry','needs_review']){
  await sql(`update public.editorial_newsletter_deliveries set status='${status}' where issue_id='${issue}'`);
  await assert.rejects(remove(issue,2),/bereits gestartet/);
  assert.equal(await sql(`select count(*) from public.editorial_publications where issue_id='${issue}'`),'1','blocked deletion removed a frozen publication');
 }
 await sql(`insert into public.editorial_issues(id,title,kind,publishes_on,created_by) values('00000000-0000-4000-8000-000000000005','Protected stadium','stadium',current_date,'${actor}')`);
 await assert.rejects(remove('00000000-0000-4000-8000-000000000005'),/nur für Newsletter/);
 await assert.rejects(sql(`set role authenticated;select public.manage_editorial_newsletter('${other}',1,'delete')`),/permission denied/);
 await assert.rejects(sql(`set role service_role;delete from public.editorial_newsletter_delivery_events`),/permission denied/);
 // Old approvals cannot be promoted. A past date alone and the first click
 // on FREIGABE (including leaving the countdown) both create zero jobs.
 await sql(await readFile(new URL('supabase/migrations/20261220185244_newsletter_production_delivery.sql',root),'utf8'));
 const worker=payload=>sql(`select public.newsletter_delivery_worker(${quote(JSON.stringify(payload))}::jsonb)`);
 const liveMail={...mail,html:'<p>{{{RESEND_UNSUBSCRIBE_URL}}}</p>',text:'{{{RESEND_UNSUBSCRIBE_URL}}}'};
 const live={issueId:other,confirmation:'FREIGABE',email:liveMail,audience:'subscribers',expectedAdditionalRecipients:NEWSLETTER_EDITORS.slice(1)};
 assert.equal((await request('status',live)).delivery.status,'cancelled');
 await assert.rejects(request('approve',{...live,audience:undefined}),/Abonnentenversand/);
 await assert.rejects(request('approve',{...live,email:mail}),/Versandfassung/);
 await assert.rejects(request('approve',{...live,expectedAdditionalRecipients:extra}),/Redaktionsadressen/);
 await sql(`update public.social_admins set access_areas=array['newsletter'];`);
 const future=await request('approve',live);
 assert.equal(future.delivery.audience,'subscribers');
 assert.deepEqual(future.delivery.additional_recipients,NEWSLETTER_EDITORS.slice(1));
 const due={action:'claim',audience:'subscribers'};
 assert.equal(await worker(due),'');
 await request('cancel',live);
 await sql(`update public.editorial_issues set publishes_on=current_date-1 where id='${other}'`);
 const start=await request('prepare',live);
 assert.ok(start.countdownStartedAt);
 await assert.rejects(request('approve',{...live,...start}),/Countdown/);
 assert.equal(await worker(due),'');
 const elapsed=await sql("select clock_timestamp()-interval '16 seconds'");
 const approved=await request('approve',{...live,countdownStartedAt:elapsed});
 assert.equal(await worker({action:'claim'}),'');
 const concurrent=await Promise.all([worker(due),worker(due)]);
 assert.equal(concurrent.filter(Boolean).length,1);
 const lease=JSON.parse(concurrent.find(Boolean));
 assert.equal(lease.id,approved.delivery.id);
 const pin={action:'pin_broadcast',id:lease.id,leaseId:lease.lease_id,subscriberCount:53,broadcastId:crypto.randomUUID(),copies:[NEWSLETTER_EDITORS[0]]};
 await assert.rejects(worker({...pin,copies:['bogus@example.org']}),/check constraint/);
 await worker(pin);
 await assert.rejects(worker(pin),/Broadcast-ID/);
 await worker({...pin,action:'failed'});
 await sql(`update public.editorial_newsletter_deliveries set next_attempt_at=now() where id='${lease.id}'`);
 const again=JSON.parse(await worker(due));
 assert.equal(again.broadcast_id,pin.broadcastId);
 assert.deepEqual(again.editorial_copies,pin.copies);
 await worker({...pin,leaseId:again.lease_id,action:'sent',providerId:pin.broadcastId+',receipt'});
 assert.equal(await worker(due),'');
 await assert.rejects(request('send_now',{...live,confirmation:'VERSENDEN'}),/bereits/);
 assert.equal(await sql(`select subscriber_count from public.editorial_newsletter_delivery_events where status='sent' and audience='subscribers'`),'53');
 console.log('Abonnentenversand, Countdown, Testarchiv, parallele Worker und Broadcast-Wiederaufnahme geprüft.');
 // Exercise the real editorial snapshot with the minimal fixture expanded to
 // include the article metadata, team and cover columns used by that function.
 await sql(`alter table public.editorial_issues add brand_settings jsonb,add advertising jsonb,add cover_settings jsonb,
   add cover_path text,add cover_alt text,add cover_credit text,add updated_at timestamptz;
 alter table public.editorial_articles add title text,add author text,add updated_by uuid,add approved_by uuid,add approved_at timestamptz,
   add version int default 1,add updated_at timestamptz,add created_at timestamptz,add position int,add department_id uuid,
   add team_id uuid,add event_snapshot jsonb,add people_snapshot jsonb,add gallery_groups jsonb,add source_snapshot jsonb,add automatic_sports boolean;
 create table public.social_teams(id uuid,slug text,sort_order int,active boolean);
 create table public.social_post_audiences(id uuid,audience_group text);`);
 const layoutMigration=await readFile(new URL('supabase/migrations/20261208113050_stadium_issue_layout.sql',root),'utf8');
 await sql(layoutMigration.slice(0,layoutMigration.indexOf('-- Keep only visible material')));
 await sql(await readFile(new URL('supabase/migrations/20261220164303_editorial_article_subtitle.sql',root),'utf8'));
 await sql(await readFile(new URL('supabase/migrations/20261220170030_editorial_article_format.sql',root),'utf8'));
 await sql(`create trigger editorial_articles_version before update on public.editorial_articles for each row execute function private.editorial_version();
 create trigger editorial_issues_version before update on public.editorial_issues for each row execute function private.editorial_version();`);
 await sql(await readFile(new URL('supabase/tests/newsletter_article_preview.sql',root),'utf8'));
 console.log('Untertitel, Freigabe und identische Bildgruppen aus der gewählten Heftfassung in Vorschau und Versand geprüft.');
 console.log('Versendete Newsletter: versioniertes Löschen inklusive Beiträgen, Revisionen, Lesefassungen, Versandauftrag und Protokoll geprüft; laufende und ungeklärte Aufträge bleiben gesperrt.');
 console.log('Sofortversand: exaktes VERSENDEN, vergangene Planungstermine, eingefrorene Fassung, gezielter Worker und unveränderliches Versandprotokoll geprüft.');
 console.log('Newsletter-DB: Freigabe, Zeiten/Sommerzeit, RLS, Inhaltsversion, Rücknahme, konkurrierende Worker, Wiederholungen und Versandarchiv geprüft. Keine Mail versendet.');
}finally{await exec('docker',['rm','-f',name]).catch(()=>{});}
