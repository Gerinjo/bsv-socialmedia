import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deliverNewsletters} from '../supabase/functions/newsletter-delivery/handler.mjs';
import {newsletterRecipientList,validateNewsletterApproval,validateNewsletterSendNow} from '../src/newsletter-delivery.mjs';
import {NEWSLETTER_EDITORS} from '../src/newsletter-recipients.mjs';
import {newsletterTemplate} from '../src/newsletter-template.mjs';
import {normalizeEditorialIssue} from '../src/editorial.mjs';
import {renderEditorialNewsletter} from '../src/newsletter.mjs';
import {NEWSLETTER_UNSUBSCRIBE_LINK} from '../src/newsletter-unsubscribe.mjs';

const addresses=['jerome.ernsberger@gmail.com','Ole.Schmal@bsvnordstern.de','socialmedia@bsvnordstern.de','Julian.Kemmer@bsvnordstern.de'];
const segmentId='76a53fca-4c76-40a7-8c56-404806f88364',broadcastId=crypto.randomUUID();
const {subject,html,text}=renderEditorialNewsletter({id:'issue',version:7,kind:'newsletter',title:'Nordstern',publishes_on:'2026-12-20',articles:[{id:'a',title:'News',body:'Hello',status:'ready'}]},newsletterTemplate,{preview:false});
const job={id:'delivery',audience:'subscribers',lease_id:'lease',recipient:addresses[0],additional_recipients:addresses.slice(1),email:{from:'BSV <info@bsvnordstern.de>',subject,html,text}};
const opts={apiKey:'test',segmentId,subscribers:async list=>{assert.deepEqual(list,addresses);return {count:53,active:[false,true,false,true]}}};
function provider(log,override=()=>undefined){
 return async(url,init)=>{
  const path=url.replace('https://api.resend.com','');
  const body=init.body&&JSON.parse(init.body);
  log.push({path,body,init});
  const response=override(path,body,init);if(response)return response;
  if(path==='/broadcasts')return Response.json({id:broadcastId});
  if(path==='/broadcasts/'+broadcastId+'/send')return Response.json({id:broadcastId});
  if(path==='/broadcasts/'+broadcastId)return Response.json({id:broadcastId,segment_id:segmentId,status:'sent'});
  if(path==='/emails/batch')return Response.json({data:body.map((_,i)=>({id:'copy-'+i}))});
  throw Error('Unexpected request');
 };
}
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
test('immediate worker claims only the confirmed subscriber job and persists the draft before sending',async()=>{
 const db=database([job,{...job,id:'unrelated'}]),log=[];
 const r=await deliverNewsletters(db,{...opts,deliveryId:job.id,fetcher:provider(log,path=>{
  if(path.endsWith('/send'))assert.equal(db.calls.at(-1).action,'pin_broadcast');
 })});
 assert.equal(r.sent,1);
 assert.deepEqual(db.calls[0],{action:'claim',audience:'subscribers',id:job.id});
 assert.equal(db.calls.filter(c=>c.action==='claim').length,1);
 assert.deepEqual(db.calls[1],{action:'pin_broadcast',id:job.id,leaseId:'lease',broadcastId,subscriberCount:53,copies:[addresses[0],addresses[2]]});
 assert.equal(db.calls[2].providerId,broadcastId+',copy-0,copy-1');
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
 assert.deepEqual(await deliverNewsletters(database([]),{...opts,fetcher}),{configured:true,sent:0});assert.equal(calls,0);
});
test('broadcast contains the personal unsubscribe token and only non-member editors receive individual copies',async()=>{
 assert.deepEqual(NEWSLETTER_EDITORS,addresses);
 assert.deepEqual(newsletterRecipientList(job),addresses);
 const db=database([{...job,email:{...job.email,to:['bad@example.com'],cc:['bad@example.com'],bcc:['bad@example.com'],scheduled_at:'now'}}]);
 const log=[];
 const result=await deliverNewsletters(db,{...opts,fetcher:provider(log)});
 assert.equal(result.sent,1);
 assert.deepEqual(log.map(item=>item.path),['/broadcasts','/broadcasts/'+broadcastId+'/send','/emails/batch']);
 const draft=log[0].body;
 assert.deepEqual(draft,{name:'Nordstern Post · delivery',segment_id:segmentId,...job.email,send:false});
 assert.ok(draft.html.includes(NEWSLETTER_UNSUBSCRIBE_LINK)&&draft.text.includes(NEWSLETTER_UNSUBSCRIBE_LINK));
 assert.deepEqual(log[2].body.map(item=>item.to),[[addresses[0]],[addresses[2]]]);
 assert.equal(log[2].init.headers['idempotency-key'],'newsletter-editors-delivery');
 for(const item of log[2].body){
  assert.doesNotMatch(JSON.stringify(item),/RESEND_UNSUBSCRIBE|abmelden|bad@example/);
  assert.match(item.text,/Redaktionskopie/);assert.match(item.html,/Redaktionskopie/);
 }
});
test('all editors already subscribed means no additional messages',async()=>{
 const log=[];
 const result=await deliverNewsletters(database(),{...opts,subscribers:async()=>({count:6,active:[true,true,true,true]}),fetcher:provider(log)});
 assert.equal(result.sent,1);assert.equal(log.length,2);
});
test('old tests, invalid recipients, missing opt-out or incomplete segment lookups cannot trigger a delivery',async()=>{
 for(const overrides of [{audience:'test'},{audience:undefined},{additional_recipients:[]},{recipient:'other@example.com'},{additional_recipients:[addresses[1],'david-mohr240297@web.de',addresses[3]]},{email:{...job.email,text:'demo'}}]){
  const log=[],db=database([{...job,...overrides}]);
  await deliverNewsletters(db,{...opts,fetcher:provider(log)});
  assert.equal(log.length,0);assert.equal(db.calls[1].action,'failed');
 }
 for(const lookup of [{count:0,active:[false,false,false,false]},{count:2,active:[]},{count:4}]){
  const log=[];
  await deliverNewsletters(database(),{...opts,subscribers:async()=>lookup,fetcher:provider(log)});
  assert.equal(log.length,0);
 }
});
test('no send if draft persistence fails, and failed broadcast sends never initiate staff copies',async()=>{
 for(const failure of ['pin','send']){
  const db=database(),original=db.rpc,log=[];
  db.rpc=async(name,args)=>failure==='pin'&&args.payload.action==='pin_broadcast'?{error:Error('failure')}:original(name,args);
  const r=await deliverNewsletters(db,{...opts,fetcher:provider(log,path=>path.endsWith('/send')?new Response('',{status:503}):undefined)});
  assert.equal(r.sent,0);assert.equal(log.length,failure==='pin'?1:2);
  assert.equal(db.calls.at(-2).action,'failed');
 }
});
test('after lost acknowledgements reuse the same broadcast, recipients and copy idempotency key',async()=>{
 const retry={...job,broadcast_id:broadcastId,editorial_copies:[addresses[2]]};
 for(const status of ['sent','draft','cancelled','changed','missing-id']){
  const db=database([retry]),log=[];
  const r=await deliverNewsletters(db,{...opts,subscribers:async()=>{throw Error('must not refetch')},fetcher:provider(log,path=>{
   if(path==='/broadcasts/'+broadcastId)return Response.json({id:broadcastId,segment_id:segmentId,status:status==='changed'?'draft':status==='missing-id'?'sent':status,subject,html:status==='changed'?'changed':html});
   if(status==='missing-id'&&path==='/emails/batch')return Response.json({data:[]});
  })});
  assert.equal(log[0].init.method,'GET');
  assert.equal(log.some(call=>call.path==='/broadcasts'),false);
  assert.equal(log.filter(call=>call.path.endsWith('/send')).length,status==='draft'?1:0);
  assert.equal(r.sent,['draft','sent'].includes(status)?1:0);
  if(r.sent){
   assert.deepEqual(log.at(-1).body.map(item=>item.to),[[addresses[2]]]);
   assert.equal(log.at(-1).init.headers['idempotency-key'],'newsletter-editors-delivery');
  }
 }
});
