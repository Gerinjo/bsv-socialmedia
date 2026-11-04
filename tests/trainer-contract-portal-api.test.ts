import assert from 'node:assert/strict';
import api from '../supabase/functions/social-media-admin-api/index.ts';
import {setResourceApiContext} from './support/resource-api-auth.ts';
const id='10000000-0000-4000-8000-000000000001',requestId='20000000-0000-4000-8000-000000000001',strokes=[[[.1,.5],[.2,.3],[.3,.6],[.4,.2],[.5,.5]]];
const c={id,status:'issued',portalVersion:0,documentHash:'a'.repeat(64),season:'2026/2027',snapshot:{season:'2026/2027',start:'2026-07-01',end:'2027-06-30',name:'Test Coach',city:'Radolfzell',paidMonths:[7,9,10,11,1,2,3,4,5,6],monthlyCents:10000},signatures:[]};
function setup(response=(payload:any)=>payload.action==='get'?c:{contracts:[c]}){const calls:any[]=[],q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{role:'sm-team',is_active:true,is_blocked:false,access_areas:[]}})},db:any={from:()=>q,rpc:async(name:string,{actor,payload}:any)=>{assert.equal(name,'trainer_contract_portal_request');assert.equal(actor,'session-owner');calls.push(payload);return {data:response(payload)};},storage:{from(){return {upload:async()=>{throw new Error('Upload must not occur');}};}}};setResourceApiContext({userClaims:{sub:'session-owner'},supabaseAdmin:db});return calls;}
const post=(body:any)=>api.fetch(new Request('https://example.test/admin',{method:'POST',body:JSON.stringify(body)}));
Deno.test('personal contract endpoint uses current identity without requiring contract-administration grants',async()=>{const calls=setup();const r=await post({action:'my_contract_list',actor:'forged',personId:'other'});assert.equal(r.status,200);assert.deepEqual(calls,[{action:'list'}]);});
Deno.test('fresh ownership denial prevents cross-person contract access',async()=>{setup(()=>({error:'Kein Zugriff',status:403}));const r=await post({action:'my_contract_get',id});assert.equal(r.status,403);assert.ok(!(await r.text()).includes('Test Coach'));});
Deno.test('admins cannot sign for a trainer and no document is uploaded on denial',async()=>{const calls=setup(p=>p.action==='get'?c:{error:'Nur der zugeordnete Trainer',status:403});const r=await post({action:'my_contract_sign',id,part:'agreement',version:0,documentHash:c.documentHash,requestId,place:'Radolfzell',strokes,confirmed:true});assert.equal(r.status,403);assert.equal(calls.at(-1).action,'sign');});
Deno.test('guardian upload checks live authorization before accepting files or touching storage',async()=>{const calls=setup(p=>p.action==='get'?c:{error:'Vertragsberechtigung erforderlich',status:403});const r=await post({action:'my_contract_guardian_upload',id,version:0,file:'data:application/pdf;base64,JVBERi0=',confirmed:true});assert.equal(r.status,403);assert.equal(calls.at(-1).action,'authorize_guardian');});
Deno.test('invalid or inherited signature steps fail before persisting any evidence',async()=>{const calls=setup();for(const part of ['constructor','toString','agreement']){const r=await post({action:'my_contract_sign',id,part,version:0,documentHash:c.documentHash,requestId,place:'Radolfzell',strokes:[],confirmed:true});assert.equal(r.status,400);}assert.equal(calls.filter(p=>p.action==='sign').length,0);});

Deno.test('preparing a payout is a canonical draft RPC without signature or storage writes',async()=>{
 const record={...c,status:'signed',hasSignedDocument:true,snapshot:{...c.snapshot,season:'2080/2081',start:'2080-07-01',end:'2081-06-30'}},calls=setup(p=>p.action==='get'?record:{...record,portalVersion:1});
 const r=await post({action:'my_contract_save_waiver_draft',id,version:0,documentHash:c.documentHash,part:'waiver_november',values:{choice:'payout'},signedAt:'2080-11-26',actor:'forged',strokes});
 assert.equal(r.status,200);assert.equal(calls.length,2);assert.equal(calls[1].action,'save_waiver_draft');assert.equal(calls[1].values.payoutCents,40000);assert.equal(calls[1].signedAt,undefined);assert.equal(calls[1].strokes,undefined);assert.equal(calls[1].actor,undefined);
});
Deno.test('draft writes honor fresh ownership denial and reject invalid choices before mutation',async()=>{
 const record={...c,status:'signed',hasSignedDocument:true,snapshot:{...c.snapshot,season:'2080/2081',start:'2080-07-01',end:'2081-06-30'}};
 let calls=setup(p=>p.action==='get'?record:{error:'Nur der zugeordnete Trainer',status:403});
 let r=await post({action:'my_contract_save_waiver_draft',id,version:0,documentHash:c.documentHash,part:'waiver_november',values:{choice:'donate'}});assert.equal(r.status,403);assert.equal(calls.at(-1).action,'save_waiver_draft');
 calls=setup(p=>record);r=await post({action:'my_contract_save_waiver_draft',id,version:0,documentHash:c.documentHash,part:'waiver_november',values:{choice:'partial',payoutCents:40001}});assert.equal(r.status,400);assert.equal(calls.length,1);
});
