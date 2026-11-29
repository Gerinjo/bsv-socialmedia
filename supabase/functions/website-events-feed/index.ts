import {createClient} from 'npm:@supabase/supabase-js@2.57.4';
import {publishedClubEvents} from '../_shared/club-events.mjs';
const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'apikey, authorization, content-type','cache-control':'public, max-age=60'};
// Deliberately public, read-only projection. Drafts and administrative fields never leave this endpoint.
Deno.serve(async request=>{
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='GET')return Response.json({error:'method_not_allowed'},{status:405,headers});
 try{const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});return Response.json({events:await publishedClubEvents(db)},{headers});}
 catch{return Response.json({error:'events_unavailable'},{status:503,headers:{...headers,'cache-control':'no-store'}});}
});
