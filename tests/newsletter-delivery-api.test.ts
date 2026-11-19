import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/newsletter-delivery/index.ts';
import {setResourceApiContext} from './support/resource-api-auth.ts';

Deno.test('newsletter worker rejects missing/wrong cron credentials before queue access',async()=>{
 const prior=Deno.env.get('SOCIAL_WORKER_CRON_SECRET');Deno.env.set('SOCIAL_WORKER_CRON_SECRET','test-cron');
 let reads=0;setResourceApiContext({supabaseAdmin:{rpc:async()=>{reads++;throw new Error('Not authorized');}}});
 try{
  for(const secret of ['', 'wrong']){
   const response=await handler(new Request('https://local.invalid',{method:'POST',headers:{'x-bsv-cron-secret':secret},body:'{}'}));
   assert.equal(response.status,401);
  }
  assert.equal(reads,0);
 }finally{if(prior===undefined)Deno.env.delete('SOCIAL_WORKER_CRON_SECRET');else Deno.env.set('SOCIAL_WORKER_CRON_SECRET',prior);}
});
Deno.test('authenticated dry run reports configuration without claiming work or sending mail',async()=>{
 const previousSecret=Deno.env.get('SOCIAL_WORKER_CRON_SECRET'),previousKey=Deno.env.get('RESEND_API_KEY');
 Deno.env.set('SOCIAL_WORKER_CRON_SECRET','test-cron');Deno.env.set('RESEND_API_KEY','test-key');
 let reads=0;setResourceApiContext({supabaseAdmin:{rpc:async()=>{reads++;throw new Error('Must not claim');}}});
 try{
  const response=await handler(new Request('https://local.invalid',{method:'POST',headers:{'x-bsv-cron-secret':'test-cron'},body:JSON.stringify({dryRun:true})}));
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{configured:true,dryRun:true,sent:0});assert.equal(reads,0);
 }finally{
  if(previousSecret===undefined)Deno.env.delete('SOCIAL_WORKER_CRON_SECRET');else Deno.env.set('SOCIAL_WORKER_CRON_SECRET',previousSecret);
  if(previousKey===undefined)Deno.env.delete('RESEND_API_KEY');else Deno.env.set('RESEND_API_KEY',previousKey);
 }
});
