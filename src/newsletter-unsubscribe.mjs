import {bsvEmailDocument,BSV_EMAIL_SPONSOR_SLOT} from './club-email.mjs';
export const NEWSLETTER_UNSUBSCRIBE_PAGE = 'https://suite.bsvnordstern.de/newsletter/abmelden';
export const NEWSLETTER_UNSUBSCRIBE_LINK = `${NEWSLETTER_UNSUBSCRIBE_PAGE}#{{{RESEND_UNSUBSCRIBE_URL}}}`;

// The personal provider URL stays in the fragment: it is never sent to the Suite server.
export function resendUnsubscribeTarget(fragment) {
  try {
    let value = fragment.replace(/^#/, '');
    if (!value.startsWith('https://')) value = decodeURIComponent(value);
    if (value.length > 8192 || /[\s<>"{}]/.test(value)) return null;
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !(url.hostname === 'resend.com' || url.hostname.endsWith('.resend.com')) || url.pathname === '/') return null;
    return url.href;
  } catch { return null; }
}

export function unsubscribeConfirmationEmail() {
  const subject = 'Nordstern Post: Deine Abmeldung ist bestätigt';
  const text = 'Deine Abmeldung ist bestätigt.\n\nDu bist jetzt von der Nordstern Post abgemeldet und erhältst keine weiteren Newsletter von uns. Du musst nichts weiter tun.\n\nDiese E-Mail bestätigt ausschließlich deine Abmeldung.\n\nGrün-weiße Grüße\nDein BSV Nordstern Radolfzell\n\nBSV Nordstern e.V. Radolfzell\nSchlesierstraße 43 · 78315 Radolfzell\ninfo@bsvnordstern.de\nImpressum: https://bsvnordstern.de/impressum\nDatenschutz: https://bsvnordstern.de/datenschutz';
  const html=bsvEmailDocument({title:'Deine Abmeldung ist bestätigt.',subtitle:'Nordstern Post',bodyHtml:'<p>Du bist jetzt von der Nordstern Post abgemeldet und erhältst keine weiteren Newsletter von uns. Du musst nichts weiter tun.</p><p>Diese E-Mail bestätigt ausschließlich deine Abmeldung.</p><p>Grün-weiße Grüße<br><strong>Dein BSV Nordstern Radolfzell</strong></p>'}).replace(BSV_EMAIL_SPONSOR_SLOT,'');
  return {subject,html,text};
}

export function renderNewsletterUnsubscribePage({background = '', crest = ''} = {}) {
  const email = unsubscribeConfirmationEmail();
  // Embed the same artwork in the demonstration mail; the action page never needs remote images.
  if(background)email.html=email.html.replaceAll('https://bsvnordstern.de/images/onboarding/email-header-organic.png',background);
  if(crest)email.html=email.html.replaceAll('https://bsvnordstern.de/images/verein/wappen/bsv-nordstern.png',crest);
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>Newsletter abmelden · BSV Nordstern</title><style>*{box-sizing:border-box}body{margin:0;background:#edf0e9;color:#193c2c;font:17px/1.65 Arial,Helvetica,sans-serif}main{max-width:680px;margin:8vh auto;padding:0 18px}.card{background:white;box-shadow:0 10px 35px rgba(9,47,32,.10)}.brand{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:34px 28px 40px;background-color:#092f20;${background?`background-image:url('${background}');background-size:cover;background-position:center;`:''}border-bottom:7px solid #f4d638;color:#ffffff}.brand-kicker{margin:0 0 14px;font-size:11px;line-height:1.6;letter-spacing:1.5px;text-transform:uppercase;color:#f4d638;font-weight:700}.brand-name{margin:0;font-size:28px;line-height:1.2;font-weight:700;overflow-wrap:anywhere}.brand-crest{display:block;flex:none;width:112px;height:auto;border:0}.content{padding:30px}h1{font-size:32px;line-height:1.2;margin:0 0 24px;color:#17613a}p{margin:0 0 20px}button,.button{display:inline-block;background:#17613a;color:#fff;border:0;padding:15px 22px;font:inherit;font-weight:bold;cursor:pointer;text-decoration:none;border-radius:4px}button:disabled{opacity:.6;cursor:wait}a{color:#17613a}a:focus-visible,button:focus-visible{outline:3px solid #c39100;outline-offset:4px}footer{padding:20px 0;font-size:13px}.small{font-size:14px;color:#516158}.demo{padding:12px;background:#fff2bd;font-size:14px}details{margin-top:24px}iframe{width:100%;height:620px;border:1px solid #ccd6cf}[hidden]{display:none!important}@media(max-width:440px){main{margin:24px auto}.content{padding:24px}.brand{padding:26px 20px 32px;gap:16px}.brand-crest{width:82px}.brand-name{font-size:23px}h1{font-size:28px}}</style></head><body><main><p class="demo" id="demo" hidden>Vorschau · Es wird niemand abgemeldet und keine E-Mail versendet.</p><section class="card"><div class="brand"><div><p class="brand-kicker">BSV Nordstern e.V.<br>Radolfzell · Seit 1956</p><p class="brand-name">NORDSTERN POST</p></div>${crest?`<img class="brand-crest" src="${crest}" width="112" height="106" alt="Wappen des BSV Nordstern Radolfzell">`:''}</div><div class="content"><h1 id="heading">Möchtest du dich abmelden?</h1><div id="intro"><p>Wenn du die Nordstern Post nicht mehr erhalten möchtest, bestätige hier deine Abmeldung.</p><p class="small">Erst mit deiner Bestätigung wirst du abgemeldet. Anschließend erhältst du eine Bestätigung per E-Mail.</p></div><form id="unsubscribe"><button type="submit" id="confirm" disabled>Abmeldung bestätigen</button></form><p id="status" role="status" aria-live="polite"></p><p><a href="https://bsvnordstern.de/" id="cancel">Newsletter behalten · Zur Vereinswebsite</a></p><noscript><p>Bitte aktiviere JavaScript, um deinen persönlichen Abmeldelink zu öffnen. Bei Fragen hilft dir <a href="mailto:info@bsvnordstern.de">info@bsvnordstern.de</a>.</p></noscript><details id="email-preview" hidden><summary>Bestätigungsmail ansehen</summary><iframe title="Vorschau der Abmeldebestätigung" sandbox></iframe></details></div></section><footer>BSV Nordstern e.V. Radolfzell<br><a href="https://bsvnordstern.de/impressum">Impressum</a> · <a href="https://bsvnordstern.de/datenschutz">Datenschutz</a></footer></main><script>
const target = (${resendUnsubscribeTarget.toString()})(location.hash);
const preview = new URLSearchParams(location.search).get('vorschau') === '1';
const form = document.querySelector('#unsubscribe'), button = document.querySelector('#confirm');
document.querySelector('#demo').hidden = !preview;
if (preview || target) button.disabled = false;
else {
  document.querySelector('#heading').textContent = 'Persönlicher Abmeldelink fehlt';
  document.querySelector('#intro').textContent = 'Bitte öffne den Abmeldelink direkt aus deiner Newsletter-E-Mail. Bei Fragen erreichst du uns unter info@bsvnordstern.de.';
  form.hidden = true;
}
form.addEventListener('submit', event => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  if (preview) {
    form.hidden = true;
    document.querySelector('#intro').hidden = true;
    document.querySelector('#heading').textContent = 'Du bist abgemeldet.';
    document.querySelector('#status').textContent = 'So sieht der Abschluss aus: Du erhältst keine weiteren Newsletter. Eine Bestätigung deiner Abmeldung kommt per E-Mail.';
    document.querySelector('#cancel').textContent = 'Zur Vereinswebsite';
    document.querySelector('#email-preview').hidden = false;
    document.querySelector('#email-preview iframe').srcdoc = ${JSON.stringify(email.html).replaceAll('<','\\u003c')};
  } else if (target) {
    document.querySelector('#status').textContent = 'Deine Abmeldung wird bei Resend bestätigt …';
    location.replace(target);
  }
});
</script></body></html>`;
}
