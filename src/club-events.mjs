// Source groups match the homepage calendar; the event type controls extra fields.
export const CLUB_EVENT_GROUPS = {
  meetings:{label:'Meetings',color:'#164f32',softColor:'#f4d638'},
  'youth-events':{label:'Jugendevents',color:'#8e3e78',softColor:'#f3d8eb'},
  spieltage:{label:'Spieltage',color:'#956315',softColor:'#fbe983'},
  foerderverein:{label:'Förderverein',color:'#235e91',softColor:'#dcebf7'},
};
export const CLUB_EVENT_TYPES = {meeting:'Versammlung / Sitzung',tournament:'Turnier',matchday:'Spieltag',flea_market:'Flohmarkt',camp:'Camp / Training',celebration:'Vereinsfest',other:'Sonstige Veranstaltung'};
export const CLUB_EVENT_TEAMS = {men:'Aktive Herren',women:'Frauen',A:'A-Jugend',B:'B-Jugend',C:'C-Jugend',D:'D-Jugend',E:'E-Jugend',F:'F-Jugend',G:'G-Jugend / Bambini',girls_A:'A-Juniorinnen',girls_B:'B-Juniorinnen',girls_C:'C-Juniorinnen',girls_D:'D-Juniorinnen',girls_E:'E-Juniorinnen',girls_F:'F-Juniorinnen',girls_G:'G-Juniorinnen',schools:'Grundschulen'};
export const CLUB_EVENT_STATUSES = {draft:'Entwurf',published:'Veröffentlicht',cancelled:'Abgesagt'};
export const clubEventCategory = event => event.event_type==='flea_market'?'flea':['tournament','matchday','camp'].includes(event.event_type)?'sport':'club';
export function clubEventInstant(date,time='00:00') {
  const target=`${date}T${time}:00`,format=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const wall=Date.parse(target+'Z');let instant=wall;
  for(let i=0;i<3;i++)instant+=wall-Date.parse(format.format(new Date(instant)).replace(' ','T')+'Z');
  if(format.format(new Date(instant)).replace(' ','T')!==target)throw new Error('Diese Uhrzeit gibt es wegen der Zeitumstellung nicht.');
  return new Date(instant).toISOString();
}
export function normalizeClubEvent(value) {
  const text=(key,max,required=false)=>{const result=String(value[key]??'').trim();if(result.length>max||(required&&!result)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(result))throw new Error('Bitte '+({title:'Titel',description:'Beschreibung',location:'Ort',image_alt:'Bildbeschreibung'}[key]||key)+' prüfen.');return result;};
  const title=text('title',180,true),description=text('description',10000),location=text('location',200),image_alt=text('image_alt',300);
  const event_type=String(value.event_type||''),calendar_group=String(value.calendar_group||''),status=String(value.status||'draft');
  if(!Object.hasOwn(CLUB_EVENT_TYPES,event_type)||!Object.hasOwn(CLUB_EVENT_GROUPS,calendar_group)||!Object.hasOwn(CLUB_EVENT_STATUSES,status))throw new Error('Bitte Termintyp, Kalender und Status auswählen.');
  const date=String(value.date||''),end_date=String(value.end_date||date);
  const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  if(!validDate(date)||!validDate(end_date)||end_date<date)throw new Error('Bitte Beginn und Enddatum prüfen.');
  if(typeof value.all_day!=='boolean')throw new Error('Bitte die Terminzeit prüfen.');
  const all_day=value.all_day,start_time=all_day?'':String(value.start_time||''),end_time=all_day?'':String(value.end_time||'');
  if(!all_day&&(!/^([01]\d|2[0-3]):[0-5]\d$/.test(start_time)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end_time)))throw new Error('Bitte Start- und Endzeit angeben.');
  if(!all_day&&clubEventInstant(end_date,end_time)<=clubEventInstant(date,start_time))throw new Error('Das Ende muss nach dem Beginn liegen.');
  const usesTeams=['tournament','matchday','camp'].includes(event_type),team_types=usesTeams?value.team_types??[]:[];
  if(!Array.isArray(team_types)||team_types.some(key=>!Object.hasOwn(CLUB_EVENT_TEAMS,key))||new Set(team_types).size!==team_types.length)throw new Error('Bitte gültige Mannschaftstypen auswählen.');
  if(event_type==='tournament'&&status==='published'&&!team_types.length)throw new Error('Bitte mindestens einen Mannschaftstyp für das Turnier auswählen.');
  const registration_required=value.registration_required??null,fee_text=text('fee_text',500);
  if(registration_required!==null&&typeof registration_required!=='boolean')throw new Error('Bitte angeben, ob eine Anmeldung erforderlich ist.');
  const registration_url=registration_required!==false&&['tournament','camp','flea_market'].includes(event_type)?text('registration_url',1500):'';
  if(registration_url){let url;try{url=new URL(registration_url);}catch{}if(!url||!['https:','http:'].includes(url.protocol)||url.username||url.password)throw new Error('Bitte einen gültigen Anmeldelink angeben.');}
  return {title,description,location,event_type,calendar_group,status,date,end_date,all_day,start_time,end_time,team_types,registration_url,registration_required,fee_text,image_alt};
}
export function clubEventAnnouncement(event) {
  return {id:'suite:'+event.id,source_kind:'club_event',source_id:event.id,sourceId:event.calendar_group,source:CLUB_EVENT_GROUPS[event.calendar_group]?.label||'Vereinstermin',title:event.title,description:event.description,date:event.date,end_date:event.end_date,time:event.all_day?'':event.start_time?.slice(0,5),location:event.location,category:clubEventCategory(event),event_type:event.event_type,team_types:event.team_types||[],registration_required:event.registration_required??null,fee_text:event.fee_text||'',url:event.registration_url||`https://bsvnordstern.de/verein/termine/?termin=${encodeURIComponent(event.id)}`,...(event.image_url?{image:{photo_url:event.image_url,alt:event.image_alt||event.title}}:{})};
}
