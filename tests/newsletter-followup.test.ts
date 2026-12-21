import assert from 'node:assert/strict';
import {handleNewsletterFollowup} from '../supabase/functions/social-media-admin-api/newsletter-followup.ts';
import {handleEditorial} from '../supabase/functions/social-media-admin-api/editorial.ts';
import {NEWSLETTER_UNSUBSCRIBE_LINK as link} from '../src/newsletter-unsubscribe.mjs';
import {BSV_LIGHT_HEADER,BSV_LIGHT_HEADER_V1_IMAGE} from '../src/christmas-header.mjs';
import {bsvEmailHeader} from '../src/club-email.mjs';

const segmentId=crypto.randomUUID(), broadcastId=crypto.randomUUID();
const target=crypto.randomUUID(), draft=crypto.randomUUID(), deliveryId=crypto.randomUUID();
const sentAt='2026-01-03T10:00:00Z';
const mail={from:'BSV <info@example.org>',subject:'Alte Fassung',html:'<p>'+link+'</p>',text:'Abmelden '+link};
const options={segmentId,broadcastKey:'fake',apiKey:'other',subscribers:async()=>({count:0,checkedAt:''})};
const preview={action:'editorial_preview_newsletter_followup',issueId:'issue',version:9};
const send={...preview,action:'editorial_send_newsletter_followup',confirmation:'NACHSENDEN',audience:'new_subscribers'};
const check=(address:string)=>({...preview,action:'editorial_newsletter_recipient',address});
const contact=(email:string)=>({id:crypto.randomUUID(),email,created_at:'2026-01-04 10:00:00.123+00',unsubscribed:false});
const fresh=contact('fresh@example.org'), second=contact('second@example.org');
const prior=contact('prior@example.org');
const older={...contact('old@example.org'),created_at:sentAt};
const unsubscribed={...contact('left@example.org'),unsubscribed:true};
const suppressed=contact('blocked@example.org'), editor=contact('editor@example.org');
const list=(data:any[],has_more=false)=>Response.json({data,has_more});

function setup(){
  const source:any={id:deliveryId,issueVersion:7,sentAt,broadcastId,history:[],
    copies:[editor.email],editors:[editor.email,'staff@example.org'],email:{...mail,to:['bad@example.org']}};
  const calls:any[]=[],rpcCalls:any[]=[],submissions:string[]=[];
  const data={
    contacts:[prior,older,unsubscribed,suppressed,editor,fresh,{...fresh,email:'FRESH@example.org'},second],
    target:[fresh,second],status:'sent',segment:segmentId,sentAt,malformed:false,failPin:false,timeout:false,
    mainReads:0,leaveAfterCheck:false,draftSegment:target,
  };
  const db={rpc:async(name:string,{actor,payload}:any)=>{
    assert.equal(name,'newsletter_followup_request');
    assert.equal(actor,'editor');
    rpcCalls.push(payload);
    if (payload.action==='source') return {data:source};
    if (payload.action==='reserve') return {data:{id:crypto.randomUUID()}};
    if (payload.action==='pin' && data.failPin) return {error:new Error('pin failed')};
    return {data:{ok:true}};
  }};
  const fetcher=async(input:any,init?:RequestInit)=>{
    const url=new URL(String(input)),path=url.pathname,body=init?.body && JSON.parse(String(init.body));
    assert.equal(url.origin,'https://api.resend.com');
    assert.equal(new Headers(init?.headers).get('authorization'),'Bearer fake');
    calls.push({path,body,method:init?.method});
    if (path==='/broadcasts/'+broadcastId) return Response.json({id:broadcastId,segment_id:data.segment,status:data.status,sent_at:data.sentAt});
    if (path==='/broadcasts/'+broadcastId+'/recipients') {
      if (url.searchParams.get('type')==='suppressed') return list([suppressed]);
      assert.equal(url.searchParams.get('type'),'sent');
      if (!url.searchParams.has('after')) return list([{id:'page+1',email:'another@example.org',contact_id:null}],true);
      assert.equal(url.searchParams.get('after'),'page+1');
      return data.malformed ? list([],true) : list([{id:'page2',email:'PRIOR@example.org',contact_id:prior.id}]);
    }
    if (path==='/broadcasts/'+draft+'/recipients') return list(data.target);
    if (path==='/segments/'+segmentId+'/contacts') {
      if (!url.searchParams.has('after')) {
        data.mainReads++;
        return list([older],true);
      }
      assert.equal(url.searchParams.get('after'),older.id);
      return list(data.contacts.filter(row=>!(data.leaveAfterCheck && data.mainReads>1 && row.id===second.id)));
    }
    if (path==='/segments') return Response.json({id:target});
    if (path.startsWith('/contacts/') && path.endsWith('/segments/'+target)) return Response.json({id:target});
    if (path==='/segments/'+target+'/contacts') return list(data.target);
    if (path==='/broadcasts') return Response.json({id:draft});
    if (path==='/broadcasts/'+draft) return Response.json({...calls.find(call=>call.path==='/broadcasts').body,id:draft,segment_id:data.draftSegment,status:'draft'});
    if (path==='/broadcasts/'+draft+'/send') {
      submissions.push(path);
      assert.equal(rpcCalls.at(-1).action,'pin');
      if (data.timeout) throw new Error('private data '+fresh.email);
      return Response.json({id:draft});
    }
    throw new Error('Unexpected request '+path);
  };
  const run=(args:any)=>handleNewsletterFollowup(db,'editor',args,options,fetcher);
  return {run,data,calls,rpcCalls,source,submissions,db};
}

Deno.test('follow-up preview is read only, filters all pages and never returns contacts or the email',async()=>{
  const {run,calls,rpcCalls}=setup();
  const result=await run({...preview,confirmation:'NACHSENDEN',audience:'new_subscribers'});
  assert.ok('token' in result && result.token);
  assert.equal(result.count,2);
  assert.equal(result.issueVersion,7);
  assert.equal(result.subject,mail.subject);
  assert.doesNotMatch(JSON.stringify(result),/example.org|abmelden|contact_id/);
  assert.ok(calls.every(call=>call.method==='GET'));
  assert.deepEqual(rpcCalls.map(item=>item.action),['source']);
});

Deno.test('only sends the frozen original to a separate verified segment and suppresses repeat delivery',async()=>{
  const {run,calls,rpcCalls,source,submissions,data}=setup();
  const selection=await run(preview);
  data.contacts.reverse();
  const args={...send,...selection,email:{subject:'tampered'},to:['evil@example.org'],segmentId,actor:'wrong'};
  assert.deepEqual(await run(args),{status:'sent',count:2});
  const additions=calls.filter(item=>item.path.startsWith('/contacts/')).map(item=>item.path);
  assert.deepEqual(additions.sort(),[fresh,second].map(c=>'/contacts/'+c.id+'/segments/'+target).sort());
  const message=calls.find(item=>item.path==='/broadcasts').body;
  assert.deepEqual(message,{name:message.name,segment_id:target,...mail,send:false});
  assert.equal(submissions.length,1);
  assert.deepEqual(rpcCalls.map(item=>item.action),['source','source','reserve','pin','sent']);
  assert.doesNotMatch(JSON.stringify(rpcCalls),/example.org/);
  source.history.push({status:'sent',broadcastId:draft,keys:rpcCalls[2].keys});
  const empty=await run(preview);
  assert.ok('count' in empty && empty.count===0);
  assert.equal((await run(check('FRESH@example.org'))).status,'followup');
  await assert.rejects(run(args),/geändert/);
  data.contacts=[{...fresh,email:'updated@example.org'},contact(second.email),contact('third@example.org')];
  const later=await run(preview);
  assert.ok('count' in later && later.count===1);
  assert.equal(submissions.length,1);
});

Deno.test('exact address lookup distinguishes original, staff copy and unknown without revealing other addresses',async()=>{
  const {run,calls}=setup();
  assert.deepEqual(await run(check('  Prior@example.org ')),{status:'sent'});
  assert.deepEqual(await run(check(editor.email)),{status:'copy'});
  assert.deepEqual(await run(check('rior@example.org')),{status:'unknown'});
  await assert.rejects(run(check('bad@example.org,two@example.org')),/einzelne/);
  assert.ok(calls.every(call=>call.method==='GET'));
});

Deno.test('the December follow-up announces the contrast fix and leaves the approved original and opt-out intact',async()=>{
  const {run,source,calls}=setup();
  const settings={colors:{...BSV_LIGHT_HEADER,image:BSV_LIGHT_HEADER_V1_IMAGE},width:960,title:'Dezember 2026'};
  const legacy=bsvEmailHeader(settings);
  const original='<head><style></style></head><!--newsletter-header:start-->'+legacy+'<!--newsletter-header:end-->'+mail.html;
  source.email.html=original;
  const selection=await run(preview);
  assert.ok('headerAdjusted' in selection && selection.headerAdjusted);
  await run({...send,...selection});
  const copy=calls.find(item=>item.path==='/broadcasts').body;
  assert.ok(copy.html.includes(BSV_LIGHT_HEADER.image));
  assert.ok(copy.html.endsWith(mail.html));
  assert.equal(copy.text,mail.text);
  assert.equal(copy.subject,mail.subject);
  assert.equal(source.email.html,original);
});

Deno.test('rejects unauthorized users, wrong confirmation, stale selections and incomplete provider pages before writes',async()=>{
  const {run,db,rpcCalls,calls,data,source}=setup();
  await assert.rejects(handleEditorial(db,'editor',preview,{allowedKinds:['stadium']}),/Berechtigung/);
  await assert.rejects(run({...send,confirmation:'VERSENDEN'}),/NACHSENDEN/);
  await assert.rejects(run({...send,audience:'subscribers'}),/NACHSENDEN/);
  assert.equal(rpcCalls.length,0);
  const selection=await run(preview);
  data.contacts=[fresh,contact('changed@example.org')];
  await assert.rejects(run({...send,...selection}),/geändert/);
  data.malformed=true;
  await assert.rejects(run(preview),/Abgleich|Empfängerabgleich/);
  data.malformed=false;
  data.status='sending';
  await assert.rejects(run(preview),/15 Minuten/);
  data.status='sent';data.sentAt=new Date().toISOString();
  await assert.rejects(run(preview),/15 Minuten/);
  data.sentAt=sentAt;data.segment=target;
  await assert.rejects(run(preview),/Empfängerabgleich/);
  source.history=[{status:'needs_review',keys:[]}];
  await assert.rejects(run(preview),/ungeklärt/);
  assert.ok(rpcCalls.every(item=>item.action==='source'));
  assert.ok(calls.every(call=>call.method==='GET'));
});

Deno.test('stops before sending on opt-out, segment changes, missing link or a failed draft reservation',async()=>{
  for (const reason of ['optout','injected','left','link','pin','wrong_segment']){
    const {run,submissions,data,rpcCalls,source}=setup();
    const selection=await run(preview);
    if (reason==='optout') data.target=[{...fresh,unsubscribed:true},second];
    if (reason==='injected') data.target=[fresh,second,editor];
    if (reason==='left') {data.mainReads=0;data.leaveAfterCheck=true;}
    if (reason==='link') source.email.text='missing';
    if (reason==='pin') data.failPin=true;
    if (reason==='wrong_segment') data.draftSegment=segmentId;
    await assert.rejects(run({...send,...selection}));
    assert.equal(rpcCalls.at(-1).action,'cancelled');
    assert.equal(submissions.length,0);
  }
});

Deno.test('an unconfirmed send is recorded for review, with no second send or provider error details',async()=>{
  const {run,submissions,data,rpcCalls}=setup();
  data.timeout=true;
  await assert.rejects(run({...send,...await run(preview)}),error=>{
    assert.match(String(error),/Nachversand unklar/);
    assert.doesNotMatch(String(error),/example.org/);
    return true;
  });
  assert.equal(rpcCalls.at(-1).action,'needs_review');
  assert.equal(rpcCalls.at(-1).broadcastId,draft);
  assert.equal(submissions.length,1);
});
