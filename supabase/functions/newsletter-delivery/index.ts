import {withSupabase} from 'npm:@supabase/server@1.4.1';
import {deliverNewsletters} from './handler.mjs';
import {newsletterDeliveryOptions,newsletterSubscribers} from '../_shared/newsletter-subscribers.ts';
export const handler=withSupabase({auth:'none'},async(request,context)=>{
 const secret=Deno.env.get('SOCIAL_WORKER_CRON_SECRET');
 if(!secret||request.headers.get('x-bsv-cron-secret')!==secret)return Response.json({error:'unauthorized'},{status:401});
 if(request.method!=='POST')return new Response('Method not allowed',{status:405});
 try{
  const body=await request.json();
  const options=newsletterDeliveryOptions();
  if(body.dryRun===true){
   const checkAddresses=body.checkAddresses ?? [];
   if(!Array.isArray(checkAddresses)||checkAddresses.length>4||checkAddresses.some(address=>typeof address!=='string'||address.length>254))return Response.json({error:'invalid_addresses'},{status:400});
   const subscribers=body.checkSubscribers===true ? await newsletterSubscribers({checkAddresses}) : undefined;
   let broadcastAccess;
   if(body.checkBroadcasts===true&&options.broadcastKey){
    const response=await fetch('https://api.resend.com/broadcasts?limit=1',{
     headers:{authorization:`Bearer ${options.broadcastKey}`},signal:AbortSignal.timeout(10000),redirect:'error'});
    broadcastAccess=response.status;
    await response.body?.cancel();
   }
   return Response.json({configured:Boolean(options.apiKey),dryRun:true,sent:0,subscribers,broadcastAccess});
  }
  if(body.dryRun!==undefined||body.checkBroadcasts!==undefined||body.checkSubscribers!==undefined||body.checkAddresses!==undefined)return Response.json({error:'dry_run_required'},{status:400});
  return Response.json(await deliverNewsletters(context.supabaseAdmin,options));
 }
 catch{return Response.json({error:'Newsletter-Versand vorübergehend nicht verfügbar.'},{status:503});}
});
export default {fetch:handler};
