// Only the authenticated editorial API and the local simulator expose this list.
// Do not bundle it into the public Suite page or newsletter reader.
export const NEWSLETTER_EDITORS = Object.freeze([
  'jerome.ernsberger@gmail.com',
  'Ole.Schmal@bsvnordstern.de',
  'socialmedia@bsvnordstern.de',
  'Julian.Kemmer@bsvnordstern.de',
]);

export function approvedNewsletterRecipients(delivery) {
  const extra = delivery.additional_recipients;
  if (delivery.recipient === NEWSLETTER_EDITORS[0] && Array.isArray(extra)) {
    if (extra.length === NEWSLETTER_EDITORS.length-1 &&
        NEWSLETTER_EDITORS.slice(1).every((address,i)=>address===extra[i])) return NEWSLETTER_EDITORS;
  }
  throw new Error('Unzulässige Newsletter-Empfänger.');
}
