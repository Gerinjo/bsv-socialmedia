import {withSupabase} from 'npm:@supabase/server@1.4.1';
import {deliverNewsletters} from './handler.mjs';
export const handler=withSupabase({auth:'none'},async(request,context)=>{
 const secret=Deno.env.get('SOCIAL_WORKER_CRON_SECRET');
 if(!secret||request.headers.get('x-bsv-cron-secret')!==secret)return Response.json({error:'unauthorized'},{status:401});
 if(request.method!=='POST')return new Response('Method not allowed',{status:405});
 try{
  const body=await request.json();
  const apiKey=Deno.env.get('RESEND_API_KEY');
  if(body.dryRun===true)return Response.json({configured:Boolean(apiKey),dryRun:true,sent:0});
  return Response.json(await deliverNewsletters(context.supabaseAdmin,{apiKey}));
 }
 catch{return Response.json({error:'Newsletter-Versand vorübergehend nicht verfügbar.'},{status:503});}
});
export default {fetch:handler};
