import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeClubEvent,clubEventInstant,clubEventAnnouncement,CLUB_EVENT_GROUPS} from '../src/club-events.mjs';
import {handleClubEvents,publishedClubEvents,resolveClubEvent,refreshClubEventArticles} from '../supabase/functions/_shared/club-events.mjs';
import {suiteHasArea,suiteNavigationAreas} from '../src/suite-access.mjs';
const base={title:'Indoor Cup',description:'Zwei Turniertage',location:'Unterseehalle',calendar_group:'youth-events',event_type:'tournament',status:'published',date:'2027-02-20',end_date:'2027-02-21',all_day:true,team_types:['D','E'],registration_url:'https://example.org/anmelden'};
test('event groups match the homepage and editorial access exposes the central workspace',()=>{
 assert.deepEqual(Object.keys(CLUB_EVENT_GROUPS),['meetings','youth-events','spieltage','foerderverein']);assert.ok(suiteHasArea(['editorial'],'events'));assert.ok(suiteNavigationAreas(['editorial']).includes('events'));assert.equal(suiteHasArea(['resources'],'events'),false);
});
test('multi-day tournament preserves team types and becomes one illustrated newsletter announcement',()=>{
 const event=normalizeClubEvent(base);assert.equal(event.end_date,'2027-02-21');assert.deepEqual(event.team_types,['D','E']);const a=clubEventAnnouncement({...event,id:'event',image_url:'https://example.org/image.jpg',image_alt:'Turnier'});assert.equal(a.category,'sport');assert.equal(a.url,base.registration_url);assert.equal(a.image.alt,'Turnier');assert.equal(a.date,'2027-02-20');
});
test('type-specific validation rejects invalid publications, unsafe links and invalid dates',()=>{
 for(const change of [{team_types:[]},{team_types:['bad']},{registration_url:'javascript:alert(1)'},{calendar_group:'__proto__'},{date:'2027-02-30'},{end_date:'2027-02-19'},{status:'bad'}])assert.throws(()=>normalizeClubEvent({...base,...change}));
 assert.doesNotThrow(()=>normalizeClubEvent({...base,status:'draft',team_types:[]}));
 const meeting=normalizeClubEvent({...base,event_type:'meeting'});assert.deepEqual(meeting.team_types,[]);assert.equal(meeting.registration_url,'');assert.equal(clubEventAnnouncement(meeting).category,'club');assert.equal(clubEventAnnouncement({...meeting,event_type:'flea_market'}).category,'flea');
});
test('registration and fee distinguish unknown, unnecessary and required instead of assuming free entry',()=>{
 const missing=normalizeClubEvent({...base,event_type:'flea_market'});assert.equal(missing.registration_required,null);assert.equal(missing.fee_text,'');
 const no=normalizeClubEvent({...base,event_type:'flea_market',registration_required:false,fee_text:'Standgebühr nach laufendem Meter'});assert.equal(no.registration_required,false);assert.equal(no.registration_url,'');assert.equal(no.fee_text,'Standgebühr nach laufendem Meter');
 const yes=normalizeClubEvent({...base,registration_required:true,fee_text:'Anmeldegebühr 20 Euro pro Mannschaft'});assert.equal(yes.registration_url,base.registration_url);assert.equal(yes.registration_required,true);
 assert.throws(()=>normalizeClubEvent({...base,registration_required:'false'}));assert.throws(()=>normalizeClubEvent({...base,fee_text:'x'.repeat(501)}));
 const announcement=clubEventAnnouncement({...no,id:'market'});assert.match(announcement.url,/\?termin=market$/);assert.equal(announcement.registration_required,false);assert.equal(announcement.fee_text,no.fee_text);
});
test('timed events use Europe/Berlin and reject DST gaps and backwards intervals',()=>{
 assert.equal(clubEventInstant('2027-01-15','18:00'),'2027-01-15T17:00:00.000Z');assert.equal(clubEventInstant('2027-07-15','18:00'),'2027-07-15T16:00:00.000Z');assert.throws(()=>clubEventInstant('2027-03-28','02:30'),/Zeitumstellung/);assert.throws(()=>normalizeClubEvent({...base,all_day:false,start_time:'18:00',end_time:'17:00',end_date:base.date}));
});
function database(results){const calls=[];return {calls,db:{from(table){const call={table,filters:[]};calls.push(call);const q=new Proxy({},{get(_t,key){if(key==='then')return resolve=>resolve({data:results.shift(),error:null});return(...args)=>{if(['select','insert','update','delete'].includes(key))call[key]=args[0]??true;if(key==='eq')call.filters.push(args);return q;};}});return q;},storage:{from:()=>({getPublicUrl:path=>({data:{publicUrl:'https://public.example/'+path}})})}}};}
test('published feed selects public fields and filters published status at the database',async()=>{
 const {db,calls}=database([[{id:'public',...base,public_image_path:'published.jpg'}]]);const events=await publishedClubEvents(db);assert.equal(events.length,1);assert.equal(events[0].image_url,'https://public.example/published.jpg');assert.deepEqual(calls[0].filters,[['status','published']]);assert.ok(!calls[0].select.includes('created_by'));assert.ok(!calls[0].select.includes('image_path,version'));
});
test('updates and deletions detect stale versions and do not trust client image paths',async()=>{
 const id='20000000-0000-4000-8000-000000000001',previous={...base,id,version:2,image_path:null,public_image_path:null};
 const stale=database([null]);await assert.rejects(handleClubEvents(stale.db,'actor',{action:'club_event_save',id,version:1,event:base}),/inzwischen/);assert.equal(stale.calls.length,1);
 const saved=database([previous,{...previous,version:3}]);await handleClubEvents(saved.db,'actor',{action:'club_event_save',id,version:2,event:{...base,image_path:'stolen.jpg'}});assert.equal(saved.calls[1].update.image_path,null);assert.ok(saved.calls[1].filters.some(f=>f[0]==='version'&&f[1]===2));
 const conflict=database([previous,null]);await assert.rejects(handleClubEvents(conflict.db,'actor',{action:'club_event_delete',id,version:2}),/inzwischen/);
});
test('selected events resolve title, dates, description, image and registration from the central record',async()=>{
 const id='20000000-0000-4000-8000-000000000001',source={...base,id,public_image_path:'cup.jpg'};
 const {db}=database([[source]]);const event=await resolveClubEvent(db,{source_id:id,source_kind:'club_event',title:'Spoofed',description:'Wrong',url:'https://bad.example/'});
 assert.equal(event.title,base.title);assert.equal(event.description,base.description);assert.equal(event.url,base.registration_url);assert.equal(event.image.photo_url,'https://public.example/cup.jpg');assert.equal(event.source_kind,'club_event');
 const gone=database([[]]);await assert.rejects(resolveClubEvent(gone.db,{source_id:id,source_kind:'club_event'}),/nicht mehr veröffentlicht/);
});
test('old copied event entries refresh from their source and invalidate the previous approval with version checks',async()=>{
 const id='20000000-0000-4000-8000-000000000001',source={...base,id,public_image_path:'cup.jpg'},article={id:'article',kind:'event',title:'Alte Kopie',body:'Alter Text',status:'ready',version:3,event_snapshot:{source_id:id}},saved={...article,version:4};
 const {db,calls}=database([[source],saved]);const refreshed=await refreshClubEventArticles(db,[article],'actor');assert.equal(refreshed.changed,1);assert.equal(calls[1].update.title,base.title);assert.equal(calls[1].update.status,'review');assert.equal(calls[1].update.approved_at,null);assert.equal(calls[1].update.event_snapshot.image.photo_url,'https://public.example/cup.jpg');assert.ok(calls[1].filters.some(([key,value])=>key==='version'&&value===3));
});
test('JSONB key ordering does not repeatedly invalidate an unchanged source snapshot',async()=>{
 const id='20000000-0000-4000-8000-000000000001',source={...base,id,public_image_path:'cup.jpg'},event=clubEventAnnouncement({...source,image_url:'https://public.example/cup.jpg'}),reverse=value=>Array.isArray(value)?value.map(reverse):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reverse(item)])):value;
 const {db,calls}=database([[source]]);const refreshed=await refreshClubEventArticles(db,[{id:'article',kind:'event',title:event.title,body:event.description,status:'ready',version:4,event_snapshot:reverse(event)}],'actor');assert.equal(refreshed.changed,0);assert.equal(calls.length,1);
 const missing=database([[]]);await assert.rejects(refreshClubEventArticles(missing.db,[{id:'article',kind:'event',title:event.title,event_snapshot:event}],'actor',{strict:true}),/nicht mehr veröffentlicht/);
});

test('calendar reads more than one database page in stable order', async()=>{
 const first=Array.from({length:500},(_,index)=>({...base,id:String(index)}));
 const {db,calls}=database([first,[{...base,id:'last'}]]);
 const events=await publishedClubEvents(db);
 assert.equal(events.length,501);
 assert.equal(events.at(-1).id,'last');
 assert.equal(calls.length,2);
});
