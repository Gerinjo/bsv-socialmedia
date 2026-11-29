import {normalizeClubEvent,clubEventAnnouncement} from '/club-events-model.mjs';
const key='bsv-club-events-preview-v1';
export function previewClubEvents(){return JSON.parse(localStorage.getItem(key)||'[]');}
export function previewClubCalendar(){return {sourceUrl:'http://localhost/termine',complete:true,events:previewClubEvents().filter(event=>event.status==='published').map(clubEventAnnouncement)};}
export function clubEventsPreviewApi(body){
 const events=previewClubEvents();
 if(body.action==='club_event_list')return {events:events.sort((a,b)=>a.date.localeCompare(b.date))};
 const previous=events.find(event=>event.id===body.id);
 if(body.id&&(!previous||previous.version!==body.version))throw new Error('Der Termin wurde inzwischen geändert oder gelöscht. Bitte neu laden.');
 if(body.action==='club_event_delete'){localStorage.setItem(key,JSON.stringify(events.filter(event=>event.id!==body.id)));return {deleted:true};}
 if(body.action!=='club_event_save')throw new Error('Unbekannte Terminaktion.');
 const event={...previous,...normalizeClubEvent({registration_required:previous?.registration_required,fee_text:previous?.fee_text,...body.event}),id:body.id||crypto.randomUUID(),version:(previous?.version||0)+1};
 if(body.removeImage){event.image_url=null;event.image_path=null;}
 if(body.imageDataUrl){event.image_url=body.imageDataUrl;event.image_path='preview/example.jpg';}
 localStorage.setItem(key,JSON.stringify([...events.filter(item=>item.id!==event.id),event]));return {event};
}
