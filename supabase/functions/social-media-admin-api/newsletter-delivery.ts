import {validateNewsletterApproval,NEWSLETTER_TEST_RECIPIENT} from '../../../src/newsletter-delivery.mjs';
import {renderEditorialNewsletter} from '../../../src/newsletter.mjs';
import {newsletterTemplate} from '../../../src/newsletter-template.mjs';
import {NEWSLETTER_UNSUBSCRIBE_LINK} from '../../../src/newsletter-unsubscribe.mjs';
import {withEditorialPeople} from '../_shared/editorial-people.ts';
import {withNewsletterGalleryImages} from '../_shared/editorial-galleries.ts';
import {withEditorialTeamPhotos} from '../_shared/editorial-team-photo.ts';

export async function handleNewsletterDelivery(db:any,actor:string,body:any){
 const rpc=async(payload:any)=>{const {data,error}=await db.rpc('newsletter_delivery_request',{actor,payload});if(error)throw error;return data;};
 if(body.action==='editorial_cancel_newsletter')return rpc({action:'cancel',issueId:body.issueId,version:body.version});
 const approved=validateNewsletterApproval(body);
 const from=Deno.env.get('NEWSLETTER_FROM')?.trim()||'BSV Nordstern Radolfzell <info@bsvnordstern.de>';
 if(!Deno.env.get('RESEND_API_KEY')||!from)throw new Error('Der Newsletter-Versand ist noch nicht eingerichtet.');
 const prepared=await rpc({action:'prepare',...approved});
 if(prepared.recipient!==NEWSLETTER_TEST_RECIPIENT)throw new Error('Unzulässiger Newsletter-Empfänger.');
 const snapshot=await withEditorialTeamPhotos(db,await withEditorialPeople(db,
  withNewsletterGalleryImages(db,prepared.snapshot),{permanent:true}));
 const {data:stadiumIssues,error}=await db.from('editorial_issues').select('id,title,kind,publishes_on,published_at,published_version').eq('kind','stadium').not('published_at','is',null);
 if(error)throw error;
 const rendered=renderEditorialNewsletter(snapshot,newsletterTemplate,{preview:false,stadiumIssues});
 // Test deliveries use the harmless unsubscribe demonstration, without a broadcast token.
 const mail={from,subject:rendered.subject,html:rendered.html.replaceAll(NEWSLETTER_UNSUBSCRIBE_LINK,'https://suite.bsvnordstern.de/newsletter/abmelden?vorschau=1'),text:rendered.text.replaceAll(NEWSLETTER_UNSUBSCRIBE_LINK,'https://suite.bsvnordstern.de/newsletter/abmelden?vorschau=1')};
 return rpc({action:'approve',...approved,email:mail});
}
