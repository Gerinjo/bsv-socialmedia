#!/usr/bin/env node
// All SQL below runs only in a disposable PostgreSQL container. No provider calls.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
const exec=promisify(execFile),name=`bsv-newsletter-test-${process.pid}`;
const root=new URL('../',import.meta.url);
const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
const sql=q=>new Promise((resolve,reject)=>{const c=execFile('docker',['exec','-i',name,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres'],{maxBuffer:2**20},(error,out,err)=>error?reject(new Error(err)):resolve(out.trim()));c.stdin.end(q);});
const actor='00000000-0000-4000-8000-000000000001',issue='00000000-0000-4000-8000-000000000002';
const mail={from:'BSV <info@bsvnordstern.de>',subject:'Approved',html:'<p>Approved</p>',text:'Approved'};
const request=(action,extra={})=>sql(`set role service_role;select public.newsletter_delivery_request('${actor}',${quote(JSON.stringify({action,issueId:issue,version:1,...extra}))}::jsonb);`).then(JSON.parse);
try{
 await exec('docker',['run','--rm','-d','--name',name,'-e','POSTGRES_PASSWORD=isolated-test-only','postgres:17-alpine']);
 for(let n=0;;n++){try{await exec('docker',['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres']);break;}catch{if(n===40)throw new Error('Testdatenbank startet nicht');await delay(300);}}
 await sql(`create role anon;create role authenticated;create role service_role bypassrls;create schema private;create schema auth;create schema cron;
 create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
 create table auth.users(id uuid primary key);insert into auth.users values('${actor}');
 create table public.social_admins(user_id uuid,role text,is_active boolean,is_blocked boolean,access_areas text[]);
 insert into public.social_admins values('${actor}','sm-team',true,false,array['editorial']);
 create table public.editorial_issues(id uuid primary key default gen_random_uuid(),title text,kind text,starts_on date,closes_on date,publishes_on date,created_by uuid,version int default 1,previewed_version int,published_version int,published_at timestamptz,newsletter_selection jsonb);
 create table public.editorial_articles(id uuid primary key default gen_random_uuid(),issue_id uuid references public.editorial_issues(id) on delete cascade,status text,body text);
 create table public.editorial_article_revisions(article_id uuid references public.editorial_articles(id) on delete cascade,snapshot jsonb);
 create table public.editorial_publications(issue_id uuid references public.editorial_issues(id),issue_version int,snapshot jsonb,published_by uuid,published_at timestamptz default now(),unique(issue_id,issue_version));
 create function public.create_editorial_issue(issue jsonb,articles jsonb,actor uuid) returns public.editorial_issues language plpgsql as $$declare result public.editorial_issues;begin
 insert into public.editorial_issues(title,kind,starts_on,closes_on,publishes_on,created_by)
 values(issue->>'title',issue->>'kind',(issue->>'starts_on')::date,(issue->>'closes_on')::date,(issue->>'publishes_on')::date,actor) returning * into result;return result;end $$;
 create function private.editorial_snapshot(target uuid) returns jsonb language sql as $$select jsonb_build_object('id',id,'version',version,'title',title,'kind',kind,'newsletter_selection',newsletter_selection,'articles',jsonb_build_array(jsonb_build_object('title','Approved','body','Approved','status','ready'))) from public.editorial_issues where id=target$$;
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
 assert.equal(await sql('select count(*) from public.editorial_newsletter_deliveries'),'0');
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
 const first=await request('approve',{confirmation:'FREIGABE',email:mail});assert.equal(first.delivery.status,'scheduled');assert.equal(first.delivery.recipient,'jerome.ernsberger@gmail.com');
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
 assert.equal(await sql('select count(*) from public.editorial_publications'),'1');
 await assert.rejects(sql(`update public.editorial_issues set version=3 where id='${issue}'`),/bereits gestartet/);
 await assert.rejects(request('cancel',{version:2}),/nicht mehr/);
 await assert.rejects(sql(`select public.newsletter_delivery_worker(${quote(JSON.stringify({action:'sent',id:claimed.id,leaseId:'00000000-0000-4000-8000-000000000099',providerId:'provider'}))})`),/Veralteter/);
 await sql(`select public.newsletter_delivery_worker(${quote(JSON.stringify({action:'failed',id:claimed.id,leaseId:claimed.lease_id}))})`);
 await sql(`update public.editorial_newsletter_deliveries set next_attempt_at=now()-interval '1 minute'`);
 const retry=JSON.parse(await sql(`select public.newsletter_delivery_worker('{"action":"claim"}')`));assert.equal(retry.id,claimed.id);assert.notEqual(retry.lease_id,claimed.lease_id);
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
 assert.equal(await sql(`select email->>'html' from public.editorial_newsletter_deliveries where id='${originalId}'`),mail.html);
 const targetClaim=JSON.parse(await sql(`select public.newsletter_delivery_worker('${JSON.stringify({action:'claim',id:immediate.delivery.id})}')`));
 assert.equal(targetClaim.id,immediate.delivery.id);assert.equal(await sql(`select status from public.editorial_newsletter_deliveries where id='${originalId}'`),'scheduled');
 await sql(`select public.newsletter_delivery_worker(${quote(JSON.stringify({action:'sent',id:targetClaim.id,leaseId:targetClaim.lease_id,providerId:'resend-test-id'}))})`);
 const log=JSON.parse(await sql(`select jsonb_agg(to_jsonb(e) order by created_at) from public.editorial_newsletter_delivery_events e where issue_id='${instant}'`));
 assert.deepEqual(log.map(e=>e.status),['scheduled','processing','sent']);assert.equal(log.at(-1).recipient,'jerome.ernsberger@gmail.com');assert.equal(log.at(-1).provider_id,'resend-test-id');assert.equal(log.at(-1).send_mode,'immediate');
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
 console.log('Versendete Newsletter: versioniertes Löschen inklusive Beiträgen, Revisionen, Lesefassungen, Versandauftrag und Protokoll geprüft; laufende und ungeklärte Aufträge bleiben gesperrt.');
 console.log('Sofortversand: exaktes VERSENDEN, vergangene Planungstermine, eingefrorene Fassung, gezielter Worker und unveränderliches Versandprotokoll geprüft.');
 console.log('Newsletter-DB: Freigabe, Zeiten/Sommerzeit, RLS, Inhaltsversion, Rücknahme, konkurrierende Worker, Wiederholungen und Versandarchiv geprüft. Keine Mail versendet.');
}finally{await exec('docker',['rm','-f',name]).catch(()=>{});}
