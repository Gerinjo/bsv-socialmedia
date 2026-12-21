export function newsletterRecipientList(delivery) {
 return [delivery.recipient,...(delivery.additional_recipients || [])];
}
export const NEWSLETTER_DELIVERY_LABELS = {
 scheduled:'Freigegeben · Versand geplant', processing:'Wird an Resend übergeben',
 retry:'Übergabe wird erneut versucht', sent:'An Resend übergeben',
 cancelled:'Erneute Freigabe erforderlich', needs_review:'Versandstatus bitte prüfen',
};
export function validateNewsletterApproval(body) {
 if(body.confirmation !== 'FREIGABE')throw new Error('Bitte zur Bestätigung exakt FREIGABE eingeben.');
 if(typeof body.issueId!=='string'||!body.issueId||!Number.isSafeInteger(body.version)||body.version<1)throw new Error('Bitte die Ausgabe neu laden.');
 return {issueId:body.issueId,version:body.version,confirmation:'FREIGABE'};
}
export function validateNewsletterSendNow(body) {
 if(body.confirmation !== 'VERSENDEN')throw new Error('Bitte zur Bestätigung exakt VERSENDEN eingeben.');
 if(typeof body.issueId!=='string'||!body.issueId||!Number.isSafeInteger(body.version)||body.version<1)throw new Error('Bitte die Ausgabe neu laden.');
 return {issueId:body.issueId,version:body.version,confirmation:'VERSENDEN'};
}
export function newsletterDeliveryEventLabel(event) {
 if(event.status==='scheduled')return event.send_mode==='immediate'?'Sofortversand bestätigt':'Terminversand freigegeben';
 if(event.status==='processing')return 'Versandversuch gestartet';
 return NEWSLETTER_DELIVERY_LABELS[event.status]||event.status;
}
export function newsletterDeliveryLabel(issue) {
 return NEWSLETTER_DELIVERY_LABELS[issue.newsletter_delivery?.status] || (issue.published_at?'Veröffentlicht · kein automatischer Versand':'Noch nicht zum Versand freigegeben');
}
