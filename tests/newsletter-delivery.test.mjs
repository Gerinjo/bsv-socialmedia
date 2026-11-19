import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deliverNewsletters} from '../supabase/functions/newsletter-delivery/handler.mjs';
import {NEWSLETTER_TEST_RECIPIENT,validateNewsletterApproval,validateNewsletterSendNow} from '../src/newsletter-delivery.mjs';
import {newsletterTemplate} from '../src/newsletter-template.mjs';
import {normalizeEditorialIssue} from '../src/editorial.mjs';
const job={id:'delivery',lease_id:'lease',recipient:NEWSLETTER_TEST_RECIPIENT,email:{from:'BSV <info@bsvnordstern.de>',subject:'Nordstern',html:'<p>Freigegeben</p>',text:'Freigegeben'}};
function database(jobs=[job]){const calls=[];return {calls,rpc:async(name,{payload})=>{assert.equal(name,'newsletter_delivery_worker');calls.push(payload);return {data:payload.action==='claim'?(jobs.shift()||null):{ok:true}};}};}
test('approval requires the exact phrase and a saved version',()=>{
 for(const confirmation of ['',null,'freigabe','FREIGABE ',' FREIGABE',true])assert.throws(()=>validateNewsletterApproval({issueId:'issue',version:1,confirmation}));
 assert.throws(()=>validateNewsletterApproval({issueId:'issue',version:'1',confirmation:'FREIGABE'}));
 assert.deepEqual(validateNewsletterApproval({issueId:'issue',version:2,confirmation:'FREIGABE',to:'someone@example.com'}),{issueId:'issue',version:2,confirmation:'FREIGABE'});
});
test('server template remains identical to the preview/export template',async()=>assert.equal(newsletterTemplate,await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8')));
test('immediate delivery requires exactly VERSENDEN independently of the scheduling phrase',()=>{
 for(const confirmation of ['',null,'FREIGABE','versenden','VERSENDEN ',' VERSENDEN'])assert.throws(()=>validateNewsletterSendNow({issueId:'issue',version:1,confirmation}));
 assert.deepEqual(validateNewsletterSendNow({issueId:'issue',version:1,confirmation:'VERSENDEN',to:'wrong@example.com'}),{issueId:'issue',version:1,confirmation:'VERSENDEN'});
});
test('immediate worker claims only the confirmed delivery and performs one attempt',async()=>{
 const db=database([job,{...job,id:'unrelated'}]);let sends=0;
 const r=await deliverNewsletters(db,{apiKey:'test',deliveryId:job.id,fetcher:async()=>{sends++;return Response.json({id:'provider-id'});}});
 assert.equal(sends,1);assert.equal(r.sent,1);assert.deepEqual(db.calls[0],{action:'claim',id:job.id});assert.equal(db.calls.filter(c=>c.action==='claim').length,1);
});
test('newsletter clock time is validated without changing stadium planning',()=>{
 const issue={title:'Ausgabe',kind:'newsletter',starts_on:'2030-01-01',closes_on:'2030-01-02',publishes_on:'2030-01-03'};
 assert.equal(normalizeEditorialIssue(issue).newsletter_send_time,'18:00');
 assert.equal(normalizeEditorialIssue({...issue,newsletter_send_time:'09:30:00'}).newsletter_send_time,'09:30');
 for(const time of ['24:00','-1:00','12:60','invalid'])assert.throws(()=>normalizeEditorialIssue({...issue,newsletter_send_time:time}));
 assert.equal('newsletter_send_time' in normalizeEditorialIssue({...issue,kind:'stadium'}),false);
});
test('empty queue or missing configuration never contacts Resend',async()=>{
 const db=database();let calls=0;const fetcher=async()=>{calls++;throw new Error('Unexpected send');};
 assert.deepEqual(await deliverNewsletters(db,{fetcher}),{configured:false,sent:0});assert.equal(db.calls.length,0);
 assert.deepEqual(await deliverNewsletters(database([]),{apiKey:'test',fetcher}),{configured:true,sent:0});assert.equal(calls,0);
});
test('only the fixed test recipient receives the frozen edition; no cc/bcc or provider scheduling',async()=>{
 const db=database([{...job,email:{...job.email,to:['bad@example.com'],cc:['bad@example.com'],bcc:['bad@example.com'],scheduled_at:'now'}}]);
 const result=await deliverNewsletters(db,{apiKey:'test',fetcher:async(url,options)=>{
  assert.equal(url,'https://api.resend.com/emails');assert.equal(options.headers['idempotency-key'],'newsletter-delivery');
  assert.deepEqual(JSON.parse(options.body),{...job.email,to:[NEWSLETTER_TEST_RECIPIENT]});
  return Response.json({id:'resend-id'});
 }});
 assert.equal(result.sent,1);assert.deepEqual(db.calls[1],{action:'sent',id:'delivery',leaseId:'lease',providerId:'resend-id'});
});
test('a different stored recipient fails closed before any provider request',async()=>{
 const db=database([{...job,recipient:'other@example.com'}]);let called=false;
 const r=await deliverNewsletters(db,{apiKey:'test',fetcher:async()=>{called=true;}});
 assert.equal(called,false);assert.equal(r.sent,0);assert.equal(db.calls[1].action,'failed');
});
test('provider errors and lost completion acknowledgements retain the same idempotency key',async()=>{
 for(const failure of ['provider','missing-id','database']){
  const db=database();const original=db.rpc;let sent=false;
  db.rpc=async(name,args)=>{if(args.payload.action==='sent'&&failure==='database'){sent=true;return {error:new Error('connection lost')};}return original(name,args);};
  const result=await deliverNewsletters(db,{apiKey:'test',fetcher:async(_url,options)=>{
   assert.equal(options.headers['idempotency-key'],'newsletter-delivery');
   return failure==='provider'?new Response('',{status:503}):Response.json(failure==='missing-id'?{}:{id:'provider-id'});
  }});
  assert.equal(result.sent,0);assert.ok(db.calls.some(c=>c.action==='failed'));if(failure==='database')assert.equal(sent,true);
 }
});
