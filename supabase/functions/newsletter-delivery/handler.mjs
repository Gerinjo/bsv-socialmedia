import {approvedNewsletterRecipients} from '../../../src/newsletter-recipients.mjs';
import {NEWSLETTER_UNSUBSCRIBE_LINK} from '../../../src/newsletter-unsubscribe.mjs';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function resend(fetcher,key,path,body,idempotencyKey) {
 const headers={authorization:`Bearer ${key}`,'content-type':'application/json'};
 if(idempotencyKey)headers['idempotency-key']=idempotencyKey;
 for(let attempt=0;;attempt++){
  const response=await fetcher('https://api.resend.com'+path,{
   method:body?'POST':'GET',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000),
  });
  if(response.ok)return response.json();
  await response.body?.cancel();
  if(response.status!==429||attempt>=2)throw new Error('Resend hat die Übergabe nicht bestätigt.');
  const wait=Math.max(1,Number(response.headers.get('retry-after'))||1);
  if(wait>4)throw new Error('Resend ist ausgelastet.');
  await new Promise(resolve=>setTimeout(resolve,wait*1000));
 }
}

// Staff copies outside the segment have no personal subscription to cancel.
function editorialCopy({from,subject,html,text}) {
 const notice='Redaktionskopie der Nordstern Post';
 const copy={
  from,subject,
  html:html.replace(/Du möchtest diesen Newsletter nicht mehr erhalten\?[\s\S]*?Auf der nächsten Seite bestätigst du deine Abmeldung\./,notice),
  text:text.replace('Newsletter abmelden: '+NEWSLETTER_UNSUBSCRIBE_LINK,notice),
 };
 if(copy.html.includes('{{{RESEND_UNSUBSCRIBE_URL}}}')||copy.text.includes('{{{RESEND_UNSUBSCRIBE_URL}}}'))throw new Error('Ungültige Redaktionskopie.');
 return copy;
}

async function submitEdition(job,rpc,{apiKey,broadcastKey,fetcher,subscribers,segmentId}){
 if(job.audience!=='subscribers'||!uuid.test(segmentId))throw new Error('Ungültiger Verteiler.');
 const editors=approvedNewsletterRecipients(job);
 const {from,subject,html,text}=job.email;
 if(!from||!subject||!html?.includes(NEWSLETTER_UNSUBSCRIBE_LINK)||!text?.includes(NEWSLETTER_UNSUBSCRIBE_LINK))throw new Error('Versandfassung fehlt.');
 const copy=editorialCopy(job.email);
 const lease={id:job.id,leaseId:job.lease_id};
 let {broadcast_id:id,editorial_copies:copies}=job;
 const broadcast=(path,body=undefined)=>resend(fetcher,broadcastKey,'/broadcasts'+path,body);
 let status='draft';
 if(!id){
  const {count,active}=await subscribers(editors);
  if(!Number.isSafeInteger(count)||count<=0||active?.length!==editors.length||active.some(value=>typeof value!=='boolean'))throw new Error('Verteiler nicht verfügbar.');
  copies=editors.filter((_,index)=>!active[index]);
  // Creating a draft cannot send mail. Never send without first storing its ID.
  const draft=await broadcast('',{name:`Nordstern Post · ${job.id}`,segment_id:segmentId,from,subject,html,text,send:false});
  id=draft.id;
  if(!uuid.test(id))throw new Error('Broadcast-ID fehlt.');
  const pinned=await rpc({action:'pin_broadcast',...lease,broadcastId:id,copies,subscriberCount:count});
  if(!pinned?.ok)throw new Error('Entwurf nicht gespeichert.');
 }else{
  if(!uuid.test(id)||!Array.isArray(copies)||new Set(copies).size!==copies.length||copies.some(address=>!editors.includes(address)))throw new Error('Ungültiger Versandauftrag.');
  // A previous send may have succeeded even when its HTTP response was lost.
  const existing=await broadcast('/'+id);
  if(existing.id!==id||existing.segment_id!==segmentId)throw new Error('Abweichender Verteiler.');
  status=existing.status;
  if(status==='draft'&&(existing.subject!==subject||existing.html!==html))throw new Error('Entwurf geändert.');
 }
 if(status==='draft'){
  const result=await broadcast(`/${id}/send`,{});
  if(result.id!==id)throw new Error('Broadcast nicht bestätigt.');
 }else if(!['queued','sending','sent'].includes(status))throw new Error('Broadcast-Status prüfen.');

 const ids=[id];
 if(copies.length){
  const messages=copies.map(address=>({...copy,to:[address]}));
  const result=await resend(fetcher,apiKey,'/emails/batch',messages,`newsletter-editors-${job.id}`);
  if(!Array.isArray(result.data)||result.data.length!==copies.length||result.data.some(item=>typeof item?.id!=='string'||!item.id))throw new Error('Redaktionskopien nicht bestätigt.');
  ids.push(...result.data.map(item=>item.id));
 }
 await rpc({action:'sent',...lease,providerId:ids.join(',')});
}

/** @param {{apiKey?: string, broadcastKey?: string, segmentId?: string, subscribers?: Function, fetcher?: typeof fetch, deliveryId?: string}} options */
export async function deliverNewsletters(db,options={}) {
 const {apiKey,broadcastKey=apiKey,segmentId,subscribers,fetcher=fetch,deliveryId}=options;
 if(!apiKey||!broadcastKey||!segmentId||!subscribers)return {configured:false,sent:0};
 const rpc=async payload=>{const {data,error}=await db.rpc('newsletter_delivery_worker',{payload});if(error)throw error;return data;};
 let sent=0;
 for(let n=0;n<(deliveryId?1:5);n++){
  const job=await rpc({action:'claim',audience:'subscribers',...(deliveryId?{id:deliveryId}:{})});
  if(!job)break;
  try {
   if(deliveryId&&job.id!==deliveryId)throw new Error('Unzulässiger Newsletter-Auftrag.');
   await submitEdition(job,rpc,{apiKey,broadcastKey,fetcher,subscribers,segmentId});
   sent++;
  }catch{
   await rpc({action:'failed',id:job.id,leaseId:job.lease_id});
  }
 }
 return {configured:true,sent};
}
