import {normalizeClubEvent,clubEventAnnouncement} from '../../../src/club-events.mjs';
const privateBucket='club-event-images',publicBucket='club-event-public';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
const conflict=()=>Object.assign(new Error('Der Termin wurde inzwischen geändert oder gelöscht. Bitte neu laden.'),{status:409});
async function row(query){const {data,error}=await query;if(error)throw new Error('Termine konnten nicht geladen oder gespeichert werden.');return data;}
export async function publishedClubEvents(db){
  // The newsletter picker also needs past and distant appointments.
  const events = [], size = 500;
  for (let start = 0; ; start += size) {
    const page = await row(db.from('club_events')
      .select('id,title,description,location,event_type,calendar_group,date,end_date,all_day,start_time,end_time,team_types,registration_url,registration_required,fee_text,image_alt,public_image_path')
      .eq('status','published').order('date').order('start_time').order('id').range(start,start+size-1));
    events.push(...page);
    if (page.length < size) break;
  }
  return events.map(({public_image_path,...event})=>({...event,image_url:public_image_path?db.storage.from(publicBucket).getPublicUrl(public_image_path).data.publicUrl:null}));
}
export async function loadSuiteCalendar(db){return {sourceUrl:'https://suite.bsvnordstern.de/termine',complete:true,events:(await publishedClubEvents(db)).map(clubEventAnnouncement)};}
export const hasClubEventReference=article=>article.kind==='event'&&uuid(article.event_snapshot?.source_id);
export async function resolveClubEvent(db,value){
  if(!uuid(value?.source_id)){if(value?.source_kind==='club_event')throw new Error('Bitte eine gültige Veranstaltung auswählen.');return null;}
  const event=(await publishedClubEvents(db)).find(event=>event.id===value.source_id);
  if(!event){if(value.source_kind==='club_event')throw new Error('Die ausgewählte Veranstaltung ist nicht mehr veröffentlicht. Bitte die Auswahl entfernen oder eine andere Veranstaltung wählen.');return null;}
  return clubEventAnnouncement(event);
}
export async function refreshClubEventArticles(db,articles,actor,{strict=false}={}){
  if(!articles.some(hasClubEventReference))return {articles,changed:0};
  const stable=value=>JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
  const sources=new Map((await publishedClubEvents(db)).map(event=>[event.id,clubEventAnnouncement(event)]));let changed=0;
  const updated=[];
  for(const article of articles){
    if(!hasClubEventReference(article)){updated.push(article);continue;}
    const event=sources.get(article.event_snapshot.source_id);
    if(!event){if(strict&&article.event_snapshot.source_kind==='club_event')throw new Error(`Die Veranstaltung „${article.title}“ ist nicht mehr veröffentlicht. Bitte aus der Ausgabe entfernen.`);updated.push(article);continue;}
    const body=event.description||event.title;
    if(article.title===event.title&&article.body===body&&stable(article.event_snapshot)===stable(event)){updated.push(article);continue;}
    const saved=await row(db.from('editorial_articles').update({title:event.title,body,original_body:body,event_snapshot:event,status:'review',approved_at:null,approved_by:null,updated_by:actor}).eq('id',article.id).eq('version',article.version).select().maybeSingle());
    if(!saved)throw conflict();updated.push(saved);changed++;
  }
  return {articles:updated,changed};
}
export async function handleClubEvents(db,actor,body){
  if(body.action==='club_event_list'){
    const events=await row(db.from('club_events').select('*').order('date').order('start_time').limit(2000));
    return {events:await Promise.all(events.map(async event=>{if(event.image_path){const {data,error}=await db.storage.from(privateBucket).createSignedUrl(event.image_path,3600);if(error)throw new Error('Terminbild konnte nicht geladen werden.');event.image_url=data.signedUrl;}return event;}))};
  }
  if(!['club_event_save','club_event_delete'].includes(body.action))throw new Error('Unbekannte Terminaktion.');
  let previous=null;const id=body.id||crypto.randomUUID();
  if(!uuid(id))throw new Error('Ungültiger Termin.');
  if(body.id){if(!Number.isInteger(body.version)||body.version<1)throw conflict();previous=await row(db.from('club_events').select('*').eq('id',id).eq('version',body.version).maybeSingle());if(!previous)throw conflict();}
  if(body.action==='club_event_delete'){
    if(!previous)throw conflict();const removed=await row(db.from('club_events').delete().eq('id',id).eq('version',body.version).select('id').maybeSingle());if(!removed)throw conflict();return {deleted:true};
  }
  const values=normalizeClubEvent({registration_required:previous?.registration_required,fee_text:previous?.fee_text,...body.event}),version=previous?previous.version+1:1;
  let image_path=body.removeImage?null:previous?.image_path||null,public_image_path=body.removeImage?null:previous?.public_image_path||null,uploaded=null,published=null;
  try{
    if(body.imageDataUrl){const match=String(body.imageDataUrl).match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);if(!match||match[2].length>7000000)throw new Error('Bitte JPG, PNG oder WebP bis 5 MB verwenden.');let bytes;try{bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));}catch{throw new Error('Ungültige Bilddatei.');}if(!bytes.length||bytes.length>5*1024*1024)throw new Error('Das Bild darf höchstens 5 MB groß sein.');
      const signature=match[1]==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:match[1]==='png'?bytes.slice(0,8).join(',')==='137,80,78,71,13,10,26,10':String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';if(!signature)throw new Error('Die Datei ist kein gültiges JPG-, PNG- oder WebP-Bild.');
      image_path=`${id}/${crypto.randomUUID()}.${match[1]}`;const {error}=await db.storage.from(privateBucket).upload(image_path,bytes,{contentType:'image/'+match[1],upsert:false});if(error)throw new Error('Bild konnte nicht hochgeladen werden.');uploaded=image_path;public_image_path=null;
    }
    if(values.status==='published'&&image_path&&!public_image_path){const {data,error}=await db.storage.from(privateBucket).download(image_path);if(error)throw new Error('Bild konnte nicht veröffentlicht werden.');public_image_path=`${id}/${crypto.randomUUID()}.${image_path.split('.').pop()}`;const result=await db.storage.from(publicBucket).upload(public_image_path,data,{contentType:data.type,upsert:false});if(result.error)throw new Error('Bild konnte nicht veröffentlicht werden.');published=public_image_path;}
    const saved={...values,image_path,public_image_path,version,updated_by:actor,updated_at:new Date().toISOString()};
    const event=await row(previous?db.from('club_events').update(saved).eq('id',id).eq('version',previous.version).select().maybeSingle():db.from('club_events').insert({id,...saved,created_by:actor}).select().single());if(!event)throw conflict();return {event};
  }catch(error){if(uploaded)await db.storage.from(privateBucket).remove([uploaded]);if(published)await db.storage.from(publicBucket).remove([published]);throw error;}
}
