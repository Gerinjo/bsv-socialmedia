import {NEWSLETTER_UNSUBSCRIBE_LINK} from '../../../src/newsletter-unsubscribe.mjs';
import {adaptLightNewsletterHeader} from '../../../src/newsletter.mjs';
import {newsletterDeliveryOptions} from '../_shared/newsletter-subscribers.ts';
import {resend} from '../newsletter-delivery/handler.mjs';

type History = {status:string, keys:string[], broadcastId:string|null};
type Source = {
  id:string, issueVersion:number, sentAt:string, broadcastId:string, editors:string[], copies:string[],
  history:History[], email:{from:string, subject:string, html:string, text:string},
};
type Contact = {id:string, email:string, created_at:string, unsubscribed:boolean};
type RequestResend = (path:string, body?:object)=>Promise<any>;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const unavailable = () => new Error('Der Empfängerabgleich mit Resend ist gerade nicht möglich.');
const changed = () => new Error('Die Empfängerauswahl hat sich geändert. Bitte den Nachversand erneut öffnen.');
const normalized = (email:string) => email.trim().toLowerCase();
const validEmail = (email:unknown):email is string =>
  typeof email==='string' && email.length<=254 && /^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email.trim());

async function fingerprint(...parts:string[]) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

// Both list endpoints use the last row's opaque id as the next cursor.
async function list(request:RequestResend,path:string) {
  const rows = [], cursors = new Set<string>();
  let url = path;
  for (;;) {
    const page = await request(url);
    if (!Array.isArray(page?.data) || typeof page.has_more!=='boolean') throw unavailable();
    for (const row of page.data) {
      if (!validEmail(row?.email)) throw unavailable();
      rows.push({...row,email:normalized(row.email)});
    }
    if (!page.has_more) return rows;
    const cursor = page.data.at(-1)?.id;
    if (typeof cursor!=='string' || !cursor || cursors.has(cursor)) throw unavailable();
    cursors.add(cursor);
    url = path+'&after='+encodeURIComponent(cursor);
  }
}

async function contacts(request:RequestResend,segmentId:string):Promise<Contact[]> {
  const rows = await list(request,'/segments/'+segmentId+'/contacts?limit=100');
  if (rows.some(row=>!uuid.test(row.id) || typeof row.unsubscribed!=='boolean')) throw unavailable();
  return rows;
}

async function recipients(request:RequestResend,id:string,type:'sent'|'suppressed') {
  if (!uuid.test(id)) throw unavailable();
  return list(request,'/broadcasts/'+id+'/recipients?type='+type+'&limit=100');
}

async function lookup(request:RequestResend,source:Source,address:string) {
  if (!validEmail(address)) throw new Error('Bitte eine einzelne E-Mail-Adresse eingeben.');
  const email = normalized(address);
  if (source.copies.some(copy=>normalized(copy)===email)) return {status:'copy'};
  if ((await recipients(request,source.broadcastId,'sent')).some(row=>row.email===email)) return {status:'sent'};
  const key = await fingerprint(source.id,'email',email);
  for (const item of source.history) {
    if (!item.keys.includes(key)) continue;
    if (item.broadcastId && (await recipients(request,item.broadcastId,'sent')).some(row=>row.email===email)) {
      return {status:'followup'};
    }
    return {status:item.status==='sent'?'accepted':'pending'};
  }
  return {status:'unknown'};
}

async function selectNew(request:RequestResend,source:Source,segmentId:string) {
  if (source.history.some(item=>item.status!=='sent')) {
    throw new Error('Ein Nachversand läuft oder ist ungeklärt. Bitte das Versandprotokoll prüfen.');
  }
  const original = await request('/broadcasts/'+source.broadcastId);
  if (original?.id!==source.broadcastId || original.segment_id!==segmentId) throw unavailable();
  // Resend may cache recipient pages for 15 minutes. Never infer a new
  // subscriber from a missing sent event alone, especially during dispatch.
  const cutoff = Math.max(Date.parse(source.sentAt),Date.parse(original.sent_at));
  if (original.status!=='sent' || !Number.isFinite(cutoff) || Date.now()-cutoff<15*60*1000) {
    throw new Error('Bitte den abgeschlossenen Versand bei Resend abwarten und nach 15 Minuten erneut prüfen.');
  }
  const excluded = new Set(source.editors.map(normalized)), knownIds = new Set<string>();
  const sent = await recipients(request,source.broadcastId,'sent');
  if (!sent.length) throw unavailable();
  for (const row of [...sent,...await recipients(request,source.broadcastId,'suppressed')]) {
    excluded.add(row.email);
    if (row.contact_id) knownIds.add(row.contact_id);
  }
  const prior = new Set(source.history.flatMap(item=>item.keys));
  const rows = await contacts(request,segmentId);
  const selected:Contact[] = [], keys:string[] = [];
  for (const row of rows) {
    const created = Date.parse(row.created_at);
    if (!row.unsubscribed && !Number.isFinite(created)) throw unavailable();
    if (row.unsubscribed || created<=cutoff || knownIds.has(row.id)) excluded.add(row.email);
  }
  for (const row of rows) {
    if (excluded.has(row.email)) continue;
    excluded.add(row.email);
    const emailKey = await fingerprint(source.id,'email',row.email);
    const idKey = await fingerprint(source.id,'contact',row.id);
    if (prior.has(emailKey) || prior.has(idKey)) continue;
    keys.push(emailKey,idKey);
    selected.push(row);
  }
  return {selected,keys};
}

async function prepareBroadcast(request:RequestResend,source:Source,segmentId:string,id:string,selected:Contact[]) {
  const {from,subject,html,text} = source.email;
  if (!from || !subject || !html?.includes(NEWSLETTER_UNSUBSCRIBE_LINK) || !text?.includes(NEWSLETTER_UNSUBSCRIBE_LINK)) {
    throw new Error('Die ursprüngliche Versandfassung mit Abmeldelink fehlt.');
  }
  const name = 'Nordstern Post · Nachversand · '+id;
  const target = (await request('/segments',{name}))?.id;
  if (!uuid.test(target) || target.toLowerCase()===segmentId.toLowerCase()) throw unavailable();
  // Only attach existing contacts. Never create or re-subscribe anyone.
  for (const contact of selected) {
    const added = await request('/contacts/'+contact.id+'/segments/'+target,{});
    if (added?.id!==target && added?.id!==contact.id) throw unavailable();
  }
  const draft = await request('/broadcasts',{name,segment_id:target,from,subject,html,text,send:false});
  if (!uuid.test(draft?.id) || draft.id.toLowerCase()===source.broadcastId.toLowerCase()) throw unavailable();
  const saved = await request('/broadcasts/'+draft.id);
  if (saved?.id!==draft.id || saved.status!=='draft' || saved.segment_id!==target ||
      saved.subject!==subject || saved.html!==html || saved.text!==text) {
    throw new Error('Der Entwurf bei Resend stimmt nicht mit der freigegebenen E-Mail oder der Empfängerauswahl überein.');
  }

  // A contact may have left or changed address during preparation. Require
  // exact membership in the new segment and active membership in the source.
  const targetRows = await contacts(request,target);
  const current = await contacts(request,segmentId);
  const includesSelection = (rows:Contact[])=>{
    const active = new Map(rows.map(row=>[row.id,row.email]));
    const inactive = new Set(rows.filter(row=>row.unsubscribed).map(row=>row.email));
    return selected.every(row=>active.get(row.id)===row.email && !inactive.has(row.email));
  };
  if (targetRows.length!==selected.length || !includesSelection(targetRows) || !includesSelection(current)) throw changed();
  return {broadcastId:draft.id as string,segmentId:target as string};
}

export async function handleNewsletterFollowup(db:any,actor:string,body:any,options=newsletterDeliveryOptions(),fetcher=fetch) {
  const {broadcastKey,segmentId} = options;
  const {action,issueId,version,confirmation} = body;
  const send = action==='editorial_send_newsletter_followup';
  if (!issueId || typeof issueId!=='string' || !Number.isSafeInteger(version) || version<1) throw changed();
  if (send && (confirmation!=='NACHSENDEN' || body.audience!=='new_subscribers')) {
    throw new Error('Bitte den Nachversand mit NACHSENDEN bestätigen.');
  }
  if (!broadcastKey || !uuid.test(segmentId)) throw unavailable();
  const request:RequestResend = async(path,data)=>{
    try { return await resend(fetcher,broadcastKey,path,data,undefined); }
    catch { throw unavailable(); }
  };
  const rpc = async(action:string,params:object={})=>{
    const {data,error} = await db.rpc('newsletter_followup_request',{actor,payload:{action,issueId,version,...params}});
    if (error) throw error;
    if (!data) throw unavailable();
    return data;
  };
  const source:Source = await rpc('source');
  if (!uuid.test(source.broadcastId) || !Array.isArray(source.history)) throw unavailable();
  if (action==='editorial_newsletter_recipient') return lookup(request,source,body.address);
  if (!send && action!=='editorial_preview_newsletter_followup') throw changed();
  const {selected,keys} = await selectNew(request,source,segmentId);
  const count = selected.length;
  const html = adaptLightNewsletterHeader(source.email.html);
  const headerAdjusted = html!==source.email.html;
  const token = await fingerprint(actor,source.id,String(version),await fingerprint(html),...keys.sort());
  if (!send) return {count,token,headerAdjusted,subject:source.email.subject,issueVersion:source.issueVersion,sentAt:source.sentAt};
  if (!count || body.count!==count || body.token!==token) throw changed();

  const deliveryId = source.id;
  const {id} = await rpc('reserve',{deliveryId,count,keys,confirmation});
  if (!uuid.test(id)) throw unavailable();
  let pinned = false, broadcastId:string|undefined;
  try {
    const draft = await prepareBroadcast(request,{...source,email:{...source.email,html}},segmentId,id,selected);
    broadcastId = draft.broadcastId;
    if (!(await rpc('pin',{deliveryId,id,...draft})).ok) throw unavailable();
    pinned = true;
    const receipt = await request('/broadcasts/'+broadcastId+'/send',{});
    if (receipt?.id!==broadcastId) throw unavailable();
    if (!(await rpc('sent',{deliveryId,id,broadcastId})).ok) throw unavailable();
    return {status:'sent',count};
  } catch (error) {
    // No automatic second attempt after a possible provider handoff.
    await rpc(pinned?'needs_review':'cancelled',{deliveryId,id,broadcastId}).catch(()=>{});
    if (pinned) throw new Error('Nachversand unklar. Bitte die Broadcast-ID im Versandprotokoll bei Resend prüfen.');
    throw error;
  }
}
