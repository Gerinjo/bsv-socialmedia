import {validateNewsletterApproval,validateNewsletterSendNow} from '../../../src/newsletter-delivery.mjs';
import {approvedNewsletterRecipients,NEWSLETTER_EDITORS} from '../../../src/newsletter-recipients.mjs';
import {newsletterDeliveryOptions} from '../_shared/newsletter-subscribers.ts';
import {deliverNewsletters} from '../newsletter-delivery/handler.mjs';
import {renderEditorialNewsletter} from '../../../src/newsletter.mjs';
import {newsletterLayoutHidden,newsletterVisibleSnapshot} from '../../../src/newsletter-visibility.mjs';
import {newsletterTemplate} from '../../../src/newsletter-template.mjs';
import {withEditorialPeople} from '../_shared/editorial-people.ts';
import {withNewsletterGalleryImages} from '../_shared/editorial-galleries.ts';
import {withEditorialTeamPhotos} from '../_shared/editorial-team-photo.ts';
import {loadNewsletterStadiumCover} from '../_shared/newsletter-stadium.ts';

export async function handleNewsletterDelivery(db:any,actor:string,body:any,{deliver=deliverNewsletters,loadStadiumCover=(stadiumIssue='')=>loadNewsletterStadiumCover(db,stadiumIssue)}={}){
 const rpc=async(payload:any)=>{const {data,error}=await db.rpc('newsletter_delivery_request',{actor,payload});if(error)throw error;return data;};
 if(body.action==='editorial_cancel_newsletter')return rpc({action:'cancel',issueId:body.issueId,version:body.version});
 const immediate=body.action==='editorial_send_newsletter_now';
 const confirmation=immediate?validateNewsletterSendNow(body):validateNewsletterApproval(body);
 if(body.audience!=='subscribers'||JSON.stringify(body.expectedRecipients)!==JSON.stringify(NEWSLETTER_EDITORS)){
  throw new Error('Bitte neu laden und den Versand an alle Abonnenten und die Redaktion prüfen.');
 }
 const approved={...confirmation,audience:'subscribers',...(!immediate&&body.countdownStartedAt?{countdownStartedAt:body.countdownStartedAt}:{})};
 const from=Deno.env.get('NEWSLETTER_FROM')?.trim()||'BSV Nordstern Radolfzell <info@bsvnordstern.de>';
 if(!Deno.env.get('RESEND_API_KEY')||!from)throw new Error('Der Newsletter-Versand ist noch nicht eingerichtet.');
 const prepared=await rpc({action:immediate?'prepare_now':'prepare',...approved});
 if(prepared.countdownStartedAt)return {countdownStartedAt:prepared.countdownStartedAt};
 const recipients=approvedNewsletterRecipients(prepared);
 let mail;
 if(!prepared.reuseDelivery){
 const snapshot=await withEditorialTeamPhotos(db,await withEditorialPeople(db,
  withNewsletterGalleryImages(db,newsletterVisibleSnapshot(prepared.snapshot)),{permanent:true}));
 let stadiumIssues=[], stadiumCover=null;
 if(!newsletterLayoutHidden(snapshot,'block:stadium')){
  const {data,error}=await db.from('editorial_issues').select('id,title,kind,publishes_on,published_at,published_version').eq('kind','stadium').not('published_at','is',null);
  if(error)throw error;
  stadiumIssues=data;
  stadiumCover=await loadStadiumCover(snapshot.newsletter_settings?.stadiumIssue || '');
 }
 const rendered=renderEditorialNewsletter(snapshot,newsletterTemplate,{preview:false,stadiumIssues,stadiumCover});
 mail={from,subject:rendered.subject,html:rendered.html,text:rendered.text};
 }
 const result=await rpc({action:immediate?'send_now':'approve',...approved,...(mail?{email:mail,expectedAdditionalRecipients:recipients.slice(1)}:{})});
 if(!immediate&&!approved.countdownStartedAt)return result;
 // Claim only this confirmed edition immediately; unrelated queued newsletters stay untouched.
 await deliver(db,{...newsletterDeliveryOptions(),deliveryId:result.delivery.id});
 return rpc({action:'status',issueId:approved.issueId,version:approved.version});
}
