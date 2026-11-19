import {NEWSLETTER_TEST_RECIPIENT} from '../../../src/newsletter-delivery.mjs';

export async function deliverNewsletters(db,{apiKey,fetcher=fetch,deliveryId}={}) {
 if(!apiKey)return {configured:false,sent:0};
 const rpc=async payload=>{const {data,error}=await db.rpc('newsletter_delivery_worker',{payload});if(error)throw error;return data;};
 let sent=0;
 for(let n=0;n<(deliveryId?1:5);n++){
  const job=await rpc({action:'claim',...(deliveryId?{id:deliveryId}:{})});
  if(!job)break;
  try {
   if(job.recipient!==NEWSLETTER_TEST_RECIPIENT||(deliveryId&&job.id!==deliveryId))throw new Error('Unzulässiger Newsletter-Auftrag.');
   const {from,subject,html,text}=job.email;
   if(!from||!subject||!html||!text)throw new Error('Versandfassung fehlt.');
   const response=await fetcher('https://api.resend.com/emails',{
    method:'POST',headers:{authorization:`Bearer ${apiKey}`,'content-type':'application/json','idempotency-key':`newsletter-${job.id}`},
    // Explicit fields prevent a stored or browser-supplied cc/bcc from expanding the audience.
    body:JSON.stringify({from,to:[NEWSLETTER_TEST_RECIPIENT],subject,html,text}),signal:AbortSignal.timeout(15000),
   });
   if(!response.ok)throw new Error('Resend hat die Übergabe nicht bestätigt.');
   const result=await response.json();
   if(typeof result.id!=='string'||!result.id)throw new Error('Resend-Bestätigung fehlt.');
   await rpc({action:'sent',id:job.id,leaseId:job.lease_id,providerId:result.id});
   sent++;
  }catch{
   await rpc({action:'failed',id:job.id,leaseId:job.lease_id});
  }
 }
 return {configured:true,sent};
}
