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
 create table public.editorial_articles(id uuid primary key default gen_random_uuid(),issue_id uuid references public.editorial_issues(id),status text,body text);
 create table public.editorial_publications(issue_id uuid references public.editorial_issues(id),issue_version int,snapshot jsonb,published_by uuid,published_at timestamptz default now(),unique(issue_id,issue_version));
 create function public.create_editorial_issue(issue jsonb,articles jsonb,actor uuid) returns public.editorial_issues language plpgsql as $$declare result public.editorial_issues;begin
 insert into public.editorial_issues(title,kind,starts_on,closes_on,publishes_on,created_by)
 values(issue->>'title',issue->>'kind',(issue->>'starts_on')::date,(issue->>'closes_on')::date,(issue->>'publishes_on')::date,actor) returning * into result;return result;end $$;
 create function private.editorial_snapshot(target uuid) returns jsonb language sql as $$select jsonb_build_object('id',id,'version',version,'title',title,'kind',kind,'newsletter_selection',newsletter_selection,'articles',jsonb_build_array(jsonb_build_object('title','Approved','body','Approved','status','ready'))) from public.editorial_issues where id=target$$;
 grant usage on schema private to service_role;grant all on all tables in schema public to service_role;
 insert into public.editorial_issues(id,title,kind,publishes_on,previewed_version,created_by) values('${issue}','Newsletter','newsletter',current_date+2,1,'${actor}');
 insert into public.editorial_articles(issue_id,status,body) values('${issue}','ready','Approved');`);
 await sql(await readFile(new URL('supabase/migrations/20261119111901_newsletter_scheduled_delivery.sql',root),'utf8'));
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
 await assert.rejects(sql(`delete from public.editorial_issues where id='${issue}'`),/bereits gestartet/);
 // An ambiguous provider response is never retried after its idempotency window.
 await sql(`update public.editorial_newsletter_deliveries set status='retry',first_attempt_at=now()-interval '24 hours',next_attempt_at=now()-interval '1 minute'`);
 assert.equal(await sql(`select public.newsletter_delivery_worker('{"action":"claim"}')`),'');assert.equal(await sql('select status from public.editorial_newsletter_deliveries'),'needs_review');
 console.log('Newsletter-DB: Freigabe, Zeiten/Sommerzeit, RLS, Inhaltsversion, Rücknahme, konkurrierende Worker, Wiederholungen und Versandarchiv geprüft. Keine Mail versendet.');
}finally{await exec('docker',['rm','-f',name]).catch(()=>{});}
