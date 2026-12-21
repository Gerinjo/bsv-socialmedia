import assert from 'node:assert/strict';
import {newsletterSubscribers,NORDSTERN_SEGMENT_ID} from '../supabase/functions/_shared/newsletter-subscribers.ts';
import {handleEditorial} from '../supabase/functions/social-media-admin-api/editorial.ts';
import {handler} from '../supabase/functions/newsletter-delivery/index.ts';
import {setResourceApiContext} from './support/resource-api-auth.ts';
import {NORDSTERN_SEGMENT_ID as unsubscribeSegment} from '../supabase/functions/newsletter-unsubscribe-webhook/handler.mjs';

const config={apiKey:'local-test',segmentId:NORDSTERN_SEGMENT_ID};
const a={id:'a',email:'Member@Example.org',unsubscribed:false};
const b={id:'b',email:'other@example.org',unsubscribed:true};
const c={id:'c',email:'new@example.org',unsubscribed:false};
Deno.test('subscriber count pages through Nordstern Post, omitting global opt-outs and duplicate addresses',async()=>{
 assert.equal(NORDSTERN_SEGMENT_ID,unsubscribeSegment);
 const urls:string[]=[];
 const result=await newsletterSubscribers({...config,fetcher:async(input,init)=>{
   const url=new URL(String(input));
   assert.equal(url.origin,'https://api.resend.com');
   assert.equal(url.pathname,'/segments/'+NORDSTERN_SEGMENT_ID+'/contacts');
   assert.equal(url.searchParams.get('limit'),'100');
   assert.equal(init?.method??'GET','GET');
   assert.equal(new Headers(init?.headers).get('authorization'),'Bearer local-test');
   const cursor=url.searchParams.get('after')||'';
   urls.push(cursor);
   return Response.json(cursor?{data:[{...a,email:'member@example.org'},c],has_more:false}:{data:[a,b],has_more:true});
 }});
 assert.deepEqual(urls,['','b']);
 assert.equal(result.count,2);
 assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
 assert.deepEqual(Object.keys(result),['count','checkedAt']);
});
Deno.test('only complete results count, empty lists show zero, rate limits retry and failures stay private',async()=>{
 let n=0;
 const empty=await newsletterSubscribers({...config,fetcher:async()=>++n===1?new Response(null,{status:429}):Response.json({has_more:false,data:[]}),sleep:async()=>{}});
 assert.equal(empty.count,0);assert.equal(n,2);
 for(const page of [{data:[a]},{has_more:true,data:[]},{has_more:true,data:[a]},{has_more:false,data:[{email:a.email}]},null]){
  let calls=0;
  await assert.rejects(newsletterSubscribers({...config,fetcher:async()=>{
   if(++calls===1)return Response.json({data:[a],has_more:true});
   if(!page)return new Response('private '+a.email,{status:403});
   return Response.json(page);
  }}),{message:'Die Abonnentenzahl ist gerade nicht verfügbar.'});
  assert.equal(calls,2);
 }
 await assert.rejects(newsletterSubscribers({...config,apiKey:''}),/nicht verfügbar/);
});
Deno.test('editorial access only exposes a count, dry run checks membership without claiming or sending mail',async()=>{
 const names=['SOCIAL_WORKER_CRON_SECRET','NEWSLETTER_RESEND_CONTACTS_API_KEY','NEWSLETTER_RESEND_SEGMENT_ID'];
 const before=names.map(name=>Deno.env.get(name)),original=globalThis.fetch;
 const db={rpc(){throw new Error('must never access the queue');}};
 const action='editorial_newsletter_subscribers';
 setResourceApiContext({supabaseAdmin:db});
 let calls=0;
 try{
  Deno.env.set(names[0],'test-only');Deno.env.set(names[1],config.apiKey);Deno.env.set(names[2],config.segmentId);
  globalThis.fetch=async (url,init)=>{
    assert.equal(String(url),'https://api.resend.com/segments/'+config.segmentId+'/contacts?limit=100');
    assert.equal(init?.method??'GET','GET');calls++;
    return Response.json({data:[a,b],has_more:false});
  };
  await assert.rejects(handleEditorial(db,'editor',{action},{allowedKinds:['stadium']}),/Berechtigung/);
  const result=await handleEditorial(db,'editor',{action,checkAddresses:[a.email],segmentId:'override'},{allowedKinds:['newsletter']});
  assert.equal(result.count,1);assert.deepEqual(Object.keys(result),['count','checkedAt']);
  const request=(dryRun:boolean)=>new Request('https://local.invalid',{method:'POST',headers:{'x-bsv-cron-secret':'test-only'},body:JSON.stringify({checkSubscribers:true,checkAddresses:[a.email,b.email],dryRun})});
  assert.equal((await handler(request(false))).status,400);
  const check=await (await handler(request(true))).json();
  assert.equal(check.sent,0);assert.equal(check.subscribers.count,1);
  assert.deepEqual(check.subscribers.active,[true,false]);assert.doesNotMatch(JSON.stringify(check),/example.org/);
  assert.equal(calls,2);
 }finally{globalThis.fetch=original;names.forEach((name,i)=>before[i]===undefined?Deno.env.delete(name):Deno.env.set(name,before[i]!));}
});
