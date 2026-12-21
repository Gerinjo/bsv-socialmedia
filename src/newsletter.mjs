import { editorialBlocks, editorialBodyHtml, editorialInline, editorialListText } from './editorial-format.mjs';
import {BSV_EMAIL_CSS,BSV_EMAIL_HEADER,bsvEmailHeader,buildClubSponsorFooter} from './club-email.mjs';
import {BSV_CHRISTMAS_HEADER,BSV_LIGHT_HEADER,BSV_LIGHT_HEADER_V1_IMAGE} from './christmas-header.mjs';
import {renderNewsletterSports} from './newsletter-sports.mjs';
import {suiteBrandColors,suiteBrandRibbon,suiteBrandBackgroundText,suiteBrandPalette,suiteBrandTextOn,SUITE_BRAND_DEFAULT} from './suite-brand.mjs';
import {suiteBrandTheme} from './brand-themes.mjs';
import {BRAND_THEME_VERSIONS} from './brand-theme-versions.mjs';
import {renderNewsletterBanner} from './newsletter-banners.mjs';
import { NEWSLETTER_UNSUBSCRIBE_LINK } from './newsletter-unsubscribe.mjs';
import {editorialSubtitle} from './editorial-publication.mjs';
import {stadiumArticleKey, stadiumVisibleArticles} from './stadium-layout.mjs';
import {newsletterArticleKey,newsletterItemHidden,newsletterLayoutHidden,newsletterVisibleSnapshot} from './newsletter-visibility.mjs';
export function newsletterDefaults(issue) {
  return {
    name: 'NORDSTERN POST', number: '', headline: issue.title,
    kicker: 'GEMEINSAM. STARK. SEIT 1956.',
    intro: 'Neuigkeiten, Menschen und Geschichten aus dem BSV Nordstern Radolfzell.',
    subject: '', preheader: '', maxWords: 120, eventForecastEnabled: true, eventForecastWeeks: 4, eventLimit: null, selectedEventIds: [], stadiumIssue: '', articleOrder: [], layoutOrder: [], layoutHidden: [],
    showName: true, showNumber: true, showDate: true,
    showHeadline: true, showKicker: true, showIntro: true,
    ...issue.newsletter_settings,
    stadiumIssue:/^\d{4}-\d{2}-ausgabe-\d+$/.test(issue.newsletter_settings?.stadiumIssue || '') ? '' : issue.newsletter_settings?.stadiumIssue || '',
  };
}
export function normalizeNewsletterSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Bitte die Newsletter-Angaben prüfen.');
  const settings = {};
  for (const [name, label, limit] of [['name','Name',80],['number','Ausgabenummer',30],['headline','Überschrift',180],['kicker','Dachzeile',120],['intro','Einleitung',1000],['subject','Betreff',180],['preheader','Vorschautext',200]]) {
    if (typeof value[name] !== 'string' || value[name].trim().length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value[name]) || (name !== 'intro' && /[\r\n]/.test(value[name]))) throw new Error(`${label}: Bitte einen gültigen Text mit höchstens ${limit} Zeichen eingeben.`);
    settings[name] = value[name].trim();
  }
  for (const name of ['showName','showNumber','showDate','showHeadline','showKicker','showIntro']) {
    if (typeof value[name] !== 'boolean') throw new Error('Ungültiger Newsletter-Schalter.');
    settings[name] = value[name];
  }
  settings.maxWords = value.maxWords ?? 120;
  if (!Number.isInteger(settings.maxWords) || settings.maxWords < 20 || settings.maxWords > 500) throw new Error('Bitte ein Wortlimit zwischen 20 und 500 eingeben.');
  settings.eventForecastEnabled = value.eventForecastEnabled ?? true;
  settings.eventForecastWeeks = value.eventForecastWeeks ?? 4;
  settings.eventLimit = value.eventLimit ?? null;
  if (typeof settings.eventForecastEnabled !== 'boolean') throw new Error('Bitte den automatischen Terminausblick prüfen.');
  if (!Number.isSafeInteger(settings.eventForecastWeeks) || settings.eventForecastWeeks < 1) throw new Error('Bitte eine positive ganze Wochenzahl eingeben.');
  if (settings.eventLimit !== null && (!Number.isSafeInteger(settings.eventLimit) || settings.eventLimit < 1)) throw new Error('Bitte eine positive ganze Terminanzahl eingeben oder das Feld für alle Termine leer lassen.');
  const ids = value.selectedEventIds ?? [];
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))) throw new Error('Bitte die ausgewählten Vereinstermine prüfen.');
  settings.selectedEventIds = [...ids];
  settings.stadiumIssue = value.stadiumIssue ?? '';
  if (typeof settings.stadiumIssue === 'string' && /^\d{4}-\d{2}-ausgabe-\d+$/.test(settings.stadiumIssue)) settings.stadiumIssue = '';
  if (typeof settings.stadiumIssue !== 'string' || settings.stadiumIssue && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(settings.stadiumIssue)) throw new Error('Bitte ein gültiges Stadionheft auswählen.');
  settings.articleOrder = normalizeNewsletterArticleOrder(value.articleOrder ?? []);
  settings.layoutOrder = normalizeNewsletterLayoutOrder(value.layoutOrder ?? []);
  settings.layoutHidden = normalizeNewsletterLayoutOrder(value.layoutHidden ?? []);
  if (settings.showName && !settings.name) throw new Error('Bitte einen Newsletter-Namen eingeben oder die Anzeige ausschalten.');
  return settings;
}

export function normalizeNewsletterArticleOrder(value) {
  if (!Array.isArray(value) || value.length > 200 || new Set(value).size !== value.length || value.some(key => typeof key !== 'string' || !/^(own|stadium):[a-zA-Z0-9_-]{1,100}$/.test(key))) throw new Error('Bitte eine gültige Reihenfolge mit höchstens 200 Artikeln verwenden.');
  return [...value];
}

export function newsletterArticles(snapshot) {
  const own = (snapshot.articles || []).filter(article => article.status !== 'waived').map((article,index) => ({...article,imported:false,layoutKey:newsletterArticleKey(article,index,'own')}));
  const imported = (snapshot.newsletter_selection?.articles || []).filter(article => article.status !== 'waived').map((article,index) => ({...article,imported:true,layoutKey:newsletterArticleKey(article,index,'stadium')}));
  const rank = new Map(normalizeNewsletterArticleOrder(snapshot.newsletter_settings?.articleOrder ?? []).map((key,index) => [key,index]));
  // Deleted articles never become placeholders; new ones follow in their
  // normal order. Without a saved layout this preserves the original sequence.
  return [...own,...imported].sort((a,b) => (rank.get(a.layoutKey) ?? rank.size) - (rank.get(b.layoutKey) ?? rank.size));
}

export function newsletterArticleCategory(article) {
  return {board:'Grußwort',youth:'Jugend',coach:'Trainerbeitrag',sports:'Sportübersicht',event:'Veranstaltung',free:'Freier Artikel'}[article.kind] || 'Artikel';
}

export function normalizeNewsletterLayoutOrder(value) {
  if (!Array.isArray(value) || value.length > 250 || new Set(value).size !== value.length || value.some(key => typeof key !== 'string' || !/^(?:(?:own|stadium):[a-zA-Z0-9_-]{1,100}|banner:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|sponsor:(?:group-\d{1,3}|club)|block:(?:announcements|stadium))$/.test(key))) throw new Error('Bitte eine gültige Reihenfolge der Newsletter-Elemente verwenden.');
  return [...value];
}

function newsletterSponsorsFollowArticle(snapshot, article) {
  // Keep the mail's sponsor groups when applying visibility to the full reader.
  return article.kind !== 'event' || !snapshot.newsletter_settings?.layoutHidden?.some(key => key.startsWith('sponsor:'));
}

export function newsletterLayout(snapshot,{full=false,includeHidden=false,includeStadium=Boolean(snapshot.newsletter_stadium_cover || snapshot.newsletter_settings?.stadiumIssue)}={}) {
  const articles=newsletterArticles(snapshot).filter(article=>full || article.kind!=='event');
  const visible=articles.filter(article=>!newsletterItemHidden(snapshot,article));
  const items=[];
  const announcements={layoutKey:'block:announcements',type:'announcements',title:'Termine & Helferlisten',category:'Terminhinweise'};
  const greeting=visible.findIndex(article=>article.kind==='board'||/gru[ßs]s?wort|begrüßung|^hallo\b|^willkommen\b/i.test(article.title||''));
  const sponsorArticleCount = visible.filter(article=>newsletterSponsorsFollowArticle(snapshot,article)).length;
  let youth=false,groups=0,index=0,sponsorIndex=0;
  if(!visible.length)items.push(announcements);
  for (const article of articles) {
    items.push({...article,type:'article',category:newsletterArticleCategory(article)});
    if (newsletterItemHidden(snapshot,article)) continue;
    if(index++===(greeting<0?0:greeting))items.push(announcements);
    if (!newsletterSponsorsFollowArticle(snapshot,article)) continue;
    youth ||= newsletterYouthArticle(article);
    if((sponsorIndex+1)%2===0 || sponsorIndex===sponsorArticleCount-1 && youth){
      items.push({layoutKey:`sponsor:group-${Math.floor(sponsorIndex/2)}`,type:'sponsors',slot:youth?'youth':'general',title:youth?'Unsere Jugendsponsoren':'Unsere Vereinssponsoren',category:'Sponsorenblock'});
      youth=false;groups++;
    }
    sponsorIndex++;
  }
  for (const block of snapshot.newsletter_settings?.banners || []) {
    const group = block.items.length>1;
    items.push({layoutKey:'banner:'+block.id,type:group?'bannerGroup':'banner',category:group?'Bannergruppe':'Banner',title:block.items.map(item=>item.title).join(' · ')});
  }
  if(includeStadium)items.push({layoutKey:'block:stadium',type:'stadium',title:'Unsere Stadionhefte',category:'Stadionheft-Hinweis'});
  if(!groups)items.push({layoutKey:'sponsor:club',type:'sponsors',slot:'general',title:'Unsere Vereinssponsoren',category:'Sponsorenblock'});
  const order=normalizeNewsletterLayoutOrder(snapshot.newsletter_settings?.layoutOrder ?? []);
  const rank=new Map(order.map((key,index)=>[key,index]));
  const sorted = items.sort((a,b)=>(rank.get(a.layoutKey)??rank.size)-(rank.get(b.layoutKey)??rank.size));
  return includeHidden ? sorted.map(item=>({...item,hidden:newsletterItemHidden(snapshot,item)})) : sorted.filter(item=>!newsletterItemHidden(snapshot,item));
}

export function newsletterLayoutVisibility(snapshot, visibility) {
  if (typeof visibility?.key !== 'string' || typeof visibility.hidden !== 'boolean') throw new Error('Bitte die Sichtbarkeit des Newsletter-Elements prüfen.');
  const available = newsletterLayout(snapshot,{includeHidden:true,includeStadium:true});
  if (!available.some(item=>item.layoutKey === visibility.key)) throw new Error('Das Newsletter-Element ist nicht mehr verfügbar. Bitte neu laden.');
  const hidden = new Set(snapshot.newsletter_settings?.layoutHidden);
  if (visibility.hidden) hidden.add(visibility.key);
  else hidden.delete(visibility.key);
  return normalizeNewsletterLayoutOrder([...hidden]);
}

export function newsletterExcerpt(body) {
  const text = String(body || '').replace(/\s+/g, ' ').trim();
  if (text.length <= 420) return text;
  const prefix = text.slice(0, 419);
  const sentence = [...prefix.matchAll(/[.!?](?=\s)/g)].at(-1);
  const end = sentence && sentence.index >= 200 ? sentence.index + 1 : prefix.lastIndexOf(' ');
  return prefix.slice(0, end > 0 ? end : 419).trimEnd() + '…';
}
// Count exactly the same tokens in the editor and in both mail formats.
function newsletterWords(text) {
  return text.matchAll(/[^\s\u200b]+/gu);
}
export function newsletterWordCount(text) {
  return [...newsletterWords(text)].length;
}
export function newsletterWordExcerpt(body, maxWords = 120) {
  const text = String(body || '').trim();
  let count = 0, end = 0;
  for (const word of newsletterWords(text)) {
    if (++count > maxWords) return text.slice(0,end) + '…';
    end = word.index + word[0].length;
  }
  return text;
}
export function newsletterReaderUrl(snapshot, articleId, origin = 'https://suite.bsvnordstern.de') {
  return `${origin}/newsletter/${encodeURIComponent(snapshot.id)}?version=${encodeURIComponent(snapshot.version)}#artikel-${encodeURIComponent(articleId)}`;
}
// An issue UUID gives each block an independent, stable random ordering.
export function newsletterSponsorSelection(pool, seed, count = 4) {
  const hash = value => { let h = 2166136261; for (const c of value) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  return [...new Map((pool || []).map(sponsor => [sponsor.id,sponsor])).values()]
    .sort((a,b) => hash(`${seed}:${a.id}`) - hash(`${seed}:${b.id}`) || a.id.localeCompare(b.id)).slice(0,count);
}
export function newsletterYouthArticle(article) {
  return article.kind === 'youth' || ['youth_department','youth_team'].includes(article.department_group) || /^(?:[a-g]-junior|junior|jugend)/i.test(article.team_slug || '');
}
function durableNewsletterPhoto(image) {
  const url = image?.photo_url || '';
  return /^https:\/\//.test(url) && !/\/object\/sign\/|[?&](token|signature|expires)=/i.test(url);
}
export function newsletterSource(publication, {full = false} = {}) {
  const snapshot = publication?.snapshot;
  if (!snapshot || snapshot.kind !== 'stadium' || !publication.published_at || !Number.isInteger(publication.issue_version) || publication.issue_version < 1) throw new Error('Dieses Stadionheft ist noch nicht veröffentlicht.');
  const rank = new Map((snapshot.stadium_layout?.order || []).map((key,index) => [key,index]));
  const articles = stadiumVisibleArticles(snapshot,snapshot.articles || []).sort((a,b) =>
    (rank.get(stadiumArticleKey(a)) ?? rank.size) - (rank.get(stadiumArticleKey(b)) ?? rank.size));
  return {
    issue_id: publication.issue_id, issue_version: publication.issue_version,
    title: snapshot.title, published_at: publication.published_at,
    articles: articles.filter(article => article.status === 'ready' && article.body?.trim()).map(article => ({
      id: article.id, kind: article.kind, department_group: article.department_group, team_slug: article.team_slug, title: article.title, subtitle: article.subtitle || '', author: article.author || '', ...(article.event ? {event:structuredClone(article.event)} : {}), ...(article.kind === 'sports' ? {sports_body:article.body} : {}), ...(full ? {body:article.body,...(article.body_format?.length ? {body_format:article.body_format} : {})} : {}), excerpt: newsletterExcerpt(article.body), excerpt_truncated: newsletterExcerpt(article.body) !== String(article.body).replace(/\s+/g,' ').trim(),
      galleries: (article.galleries || []).map(group => ({
        id: group.id, title: group.title, cover_id: group.cover_id,
        images: (group.images || []).filter(durableNewsletterPhoto).map(image => ({id:image.id,photo_url:image.photo_url,alt:image.alt || article.title})),
      })).filter(group => group.images.length),
      people: (article.people || []).filter(durableNewsletterPhoto).map(person => ({name:person.name,role:person.role,photo_url:person.photo_url})),
    })),
  };
}
export function newsletterSelection(source, articleIds, subtitles = {}) {
  if (!Array.isArray(articleIds) || articleIds.length > 30 || new Set(articleIds).size !== articleIds.length || articleIds.some(id => typeof id !== 'string' || !source.articles.some(article => article.id === id))) throw new Error('Bitte bis zu 30 verfügbare Artikel aus diesem Heft auswählen.');
  if (!articleIds.length) return null;
  if (!subtitles || typeof subtitles !== 'object' || Array.isArray(subtitles)) throw new Error('Bitte die Untertitel prüfen.');
  const articles = source.articles.filter(article => articleIds.includes(article.id)).map(({body: _body, body_format: _format, ...article}) => ({
    ...article, subtitle:editorialSubtitle(Object.hasOwn(subtitles, article.id) ? subtitles[article.id] : article.subtitle),
  }));
  return {...source, articles:structuredClone(articles)};
}
export function newsletterArticleUrl(selection, article, origin = 'https://suite.bsvnordstern.de') {
  return `${origin}/stadionheft/${encodeURIComponent(selection.issue_id)}?version=${encodeURIComponent(selection.issue_version)}#artikel/${encodeURIComponent(article.id)}`;
}

export function publishedNewsletterStadiumIssues(issues = []) {
  return [...new Map(issues.filter(issue =>
    issue.kind === 'stadium' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(issue.id) &&
    issue.published_at && Number.isFinite(Date.parse(issue.published_at)) &&
    Number.isInteger(issue.published_version) && issue.published_version > 0,
  ).map(issue => [issue.id,issue])).values()]
    .sort((a,b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.id.localeCompare(b.id));
}

export function newsletterEventCategory(event) {
  if (['club','flea','sport'].includes(event.category)) return event.category;
  const title = String(event.title || '');
  if (/flohmarkt|trödel|basar|kleider(?:markt|börse)|tauschbörse/i.test(title)) return 'flea';
  if (/versammlung|sitzung|vereinsrat|vorstands|\bjhv\b/i.test(title)) return 'club';
  if (/cup|turnier|meisterschaft|fu[ßs]s?ball|futsal|bambini|sport(?:fest|tag|event)|\bcamp\b/i.test(title)) return 'sport';
  return /jugend|youth|spieltag|sport|editorial/i.test(`${event.sourceId || ''} ${event.source || ''}`) ? 'sport' : 'club';
}

export function newsletterForecastEnd(publishesOn, weeks) {
  const end = Date.parse(publishesOn) + (weeks * 7 - 1) * 86400000;
  if (!Number.isFinite(end) || end > Date.parse('9999-12-31')) throw new Error('Das Ende des Terminausblicks liegt außerhalb des Kalenderbereichs.');
  return new Date(end).toISOString().slice(0,10);
}

// Re-resolve the chosen IDs against published calendar data. Only a preview
// refreshes this snapshot. Export and delivery keep the reviewed dates.
export function newsletterCalendarSnapshot(issue, calendar) {
  const {eventForecastEnabled, eventForecastWeeks, selectedEventIds} = newsletterDefaults(issue);
  const selected = new Set(selectedEventIds);
  const until = eventForecastEnabled && issue.publishes_on ? newsletterForecastEnd(issue.publishes_on,eventForecastWeeks) : null;
  const events = [];
  for (const event of calendar.events) {
    const chosen = selected.delete(event.source_id);
    if (!chosen && !(until && event.date <= until && (event.end_date || event.date) >= issue.publishes_on)) continue;
    const {source_id,title,date,end_date,time,location,category,url,image} = event;
    events.push({source_id,title,date,end_date,time,location,category,url,...(image ? {image} : {})});
  }
  if (selected.size) throw new Error('Ein ausgewählter Termin ist nicht mehr veröffentlicht. Bitte unter „Termine auswählen“ prüfen und entfernen.');
  return {...calendar,events};
}

// A manual pick bypasses the time window and any optional automatic count.
// Mark it before grouping so a duplicate calendar/article pair appears once.
export function newsletterEventPlan(events, publishesOn, {eventForecastWeeks = 4,eventLimit = null,eventForecastEnabled = true,selectedEventIds = []} = {}) {
  const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
  if (!validDate(publishesOn)) throw new Error('Bitte das Erscheinungsdatum für den Terminausblick prüfen.');
  const addDays = (date,days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0,10);
  const until = eventForecastEnabled ? newsletterForecastEnd(publishesOn,eventForecastWeeks) : null;
  const selected = new Set(selectedEventIds);
  const canonicalTitle = title => {
    const parts = String(title).split(/\s+[–—]\s+/);
    return parts.length > 1 && /junior|bambini|\bu\d|\b[a-g]-|tag\s*[12]/i.test(parts.slice(1).join(' ')) ? parts[0].trim() : String(title);
  };
  const key = title => String(title).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const grouped = [];
  const sorted = events.filter(event => event.title && validDate(event.date))
    .map(event => ({...event,category:newsletterEventCategory(event),explicitCategory:['club','flea','sport'].includes(event.category),end_date:validDate(event.end_date) && event.end_date >= event.date ? event.end_date : event.date}))
    .sort((a,b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  for (const event of sorted) {
    const chosen = selected.has(event.source_id) || (!eventForecastEnabled && event.source === 'editorial');
    if (!chosen && !eventForecastEnabled) continue;
    // A sporting event may use age-group subtitles on its separate day entries.
    // Meetings and markets on neighbouring days remain separate appointments.
    const base = event.category === 'sport' && /cup|turnier|camp/i.test(event.title) ? canonicalTitle(event.title) : event.title;
    const previous = grouped.find(candidate => candidate.key === key(base) &&
      (!candidate.location || !event.location || key(candidate.location) === key(event.location)) &&
      (event.date <= candidate.end_date && event.end_date >= candidate.date && (!event.time || !candidate.time || event.time === candidate.time) ||
        candidate.category === event.category && event.category === 'sport' && /cup|turnier|camp|sporttage/i.test(base) && event.date === addDays(candidate.end_date,1)));
    if (!previous) {
      grouped.push({...event,key:key(base),chosen});
      continue;
    }
    previous.chosen ||= chosen;
    if (previous.date !== event.date && previous.title !== event.title) previous.title = base;
    const differentTimes = previous.date !== event.date && previous.time && event.time && previous.time !== event.time;
    if (event.explicitCategory) previous.category = event.category;
    previous.end_date = previous.end_date > event.end_date ? previous.end_date : event.end_date;
    previous.image ||= event.image;
    previous.location ||= event.location;
    previous.time ||= event.time;
    if (differentTimes) previous.time = '';
    previous.draft ||= event.draft;
    // Prefer an explicitly selected article as the destination for more details.
    if (event.source === 'editorial') previous.url = event.url;
  }
  const automatic = eventForecastEnabled ? grouped.filter(event => event.date <= until && event.end_date >= publishesOn) : [];
  const included = new Set(eventLimit == null ? automatic : automatic.slice(0,eventLimit));
  const visible = grouped.filter(event => event.chosen || included.has(event));
  const eligible = new Set([...automatic,...visible]);
  return {from:publishesOn,until,events:visible.map(({key:_key,explicitCategory:_explicit,chosen:_chosen,...event}) => event),total:eligible.size};
}

// The mail shell is derived from the Nordstern Post website edition.
// No browser scripts or stadium reader assets are included in a newsletter.
export function renderEditorialNewsletter(snapshot, template, { preview = true, stadiumIssues = [], stadiumCover = snapshot.newsletter_stadium_cover || null, stadiumOrigin = 'https://suite.bsvnordstern.de', unsubscribePreviewUrl = 'https://suite.bsvnordstern.de/newsletter/abmelden?vorschau=1', full = false, readerUrl = null } = {}) {
  if (snapshot.kind !== 'newsletter') throw new Error('Bitte eine Newsletter-Ausgabe auswählen.');
  snapshot = newsletterVisibleSnapshot(snapshot);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const articles = (snapshot.articles || []).filter(article => article.status !== 'waived');
  const selection = snapshot.newsletter_selection;
  const imported = selection?.articles || [];
  const combined = newsletterArticles(snapshot);
  if (!preview && ((!articles.length && !imported.length) || articles.some(article => article.status !== 'ready' || !article.body?.trim()))) {
    throw new Error('Bitte mindestens einen sichtbaren Newsletter-Beitrag aufnehmen und alle sichtbaren Beiträge freigeben.');
  }
  // Detect each URL before applying emphasis so a partly bold link has one destination.
  const linkText = (value, marks) => {
    let offset = 0;
    return String(value ?? '').split(/(https?:\/\/[^\s<>"']+)/g).map(text => {
      const label = editorialInline({text,marks,offset},escape).replaceAll('\n', '<br />');
      offset += text.length;
      if (!/^https?:\/\//.test(text)) return label;
      let url;
      try { url = new URL(text); } catch { return label; }
      if (url.username || url.password) return label;
      return `<a href="${escape(url.href)}" style="color:#17613a;overflow-wrap:anywhere;">${label}</a>`;
    }).join('');
  };
  const month = new Date(`${snapshot.publishes_on}T12:00:00Z`).toLocaleDateString('de-DE', {month:'long',year:'numeric', timeZone:'Europe/Berlin'});
  const settings = normalizeNewsletterSettings(newsletterDefaults(snapshot));
  const title = settings.subject || snapshot.title;
  const firstText = articles.find(article => article.kind !== 'event' && article.body?.trim())?.body || imported.find(article => article.kind !== 'event')?.excerpt;
  const preheader = settings.preheader || newsletterWordExcerpt(firstText, settings.maxWords).replace(/\s+/g, ' ').slice(0, 160) || settings.intro;
  const edition = [settings.showNumber && settings.number ? `Ausgabe ${settings.number}` : '', settings.showDate ? month : ''].filter(Boolean).join(' · ');
  const text = [settings.showName ? `✦ ${settings.name}` : '', edition,
    settings.showKicker ? settings.kicker : '', settings.showHeadline ? settings.headline : '', settings.showIntro ? settings.intro : ''].filter(Boolean);
  const imageSource = (image, title, includeInText = true) => {
    const url = image.photo_url || '';
    if (!durableNewsletterPhoto(image) && !preview) throw new Error(`„${title}“ enthält ein Bild ohne dauerhaften öffentlichen Link. Für die E-Mail bitte zuerst eine dauerhafte Bildadresse bereitstellen.`);
    const localImage = snapshot.demo && preview && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url);
    if (!/^https?:\/\//.test(url) && !localImage) return '';
    if (includeInText) text.push(`${image.alt || title}: ${localImage ? '(Bild aus lokaler Vorschau)' : url}`);
    return url;
  };
  const photoFrame = 'box-sizing:border-box;padding:5px;border:1px solid #bdcdc2;background-color:#ffffff;box-shadow:0 2px 5px rgba(9,47,32,.12);';
  const imageMarkup = (image, title, width, frame = false) => {
    const url = imageSource(image,title);
    return url ? `<img src="${escape(url)}" alt="${escape(image.alt || title)}" width="${width}" style="display:block;width:100%;max-width:${width}px;height:auto;${frame ? photoFrame : 'border:0;'}" />` : '';
  };
  // Older imported editions contain only a flat image list.
  const groupsFor = article => article.galleries?.length ? article.galleries : article.images?.length ? [{images:article.images}] : [];
  const renderPhotos = (article, id, articleLink) => {
    const groups = groupsFor(article);
    const maxWidth = groups.length > 1 ? 'calc(50% - 12px)' : 'calc(100% - 12px)';
    const cards = groups.map((group,index) => {
      const title = group.title || (groups.length > 1 ? `Bildergalerie ${index+1}` : 'Bildergalerie');
      const images = (group.images || []).map(image => ({
        id:image.id, alt:image.alt || group.title || article.title, src:imageSource(image,article.title,false),
      })).filter(image => image.src);
      if (!images.length) return '';
      const start = Math.max(0,images.findIndex(image => image.id === group.cover_id));
      const cover = images[start];
      const key = `galerie-${id}-${group.id || index+1}`;
      const url = full ? cover.src : articleLink.split('#')[0] + '#' + encodeURIComponent(key);
      const count = images.length === 1 ? '1 Bild' : `${images.length} Bilder`;
      const gallery = preview ? ` data-gallery-title="${escape(title)}" data-gallery-start="${start}" data-gallery-images="${escape(JSON.stringify(images))}"` : '';
      text.push(`${title} · ${count}: ${url}\n${cover.alt}: ${cover.src}`);
      return `<a id="${escape(key)}" data-newsletter-gallery${gallery} href="${escape(url)}" target="_blank" rel="noopener" aria-label="${escape(title)} · ${count} ansehen" style="display:inline-block;vertical-align:top;box-sizing:border-box;width:212px;max-width:${maxWidth};margin:0 12px 14px 0;text-decoration:none;color:#193c2c;overflow-wrap:anywhere;">
        <img src="${escape(cover.src)}" alt="${escape(cover.alt)}" width="212" style="display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;${photoFrame}" />
        <strong style="display:block;margin:8px 0 2px;font-size:15px;line-height:20px;">${escape(title)}</strong>
        <span style="display:block;color:#17613a;font-size:13px;line-height:19px;">${count} ansehen →</span></a>`;
    }).join('');
    return cards ? `<div data-newsletter-photos style="margin:20px 0 0;font-size:0;">${cards}</div>` : '';
  };
  const renderPortraits = people => {
    const portraits = (people || []).filter(person => person.photo_url).map(person =>
      `<div class="newsletter-person" style="margin:0 0 12px;">${imageMarkup({photo_url:person.photo_url,alt:person.name},person.name,112,true)}<p style="margin:6px 0 0;font-size:12px;line-height:18px;"><strong>${escape(person.name)}</strong><br />${escape(person.role)}</p></div>`
    ).join('');
    return portraits ? `<div class="newsletter-portrait" style="width:112px;max-width:100%;">${portraits}</div>` : '';
  };
  const rows = [];
  const textPrefixCount=text.length, blocks=new Map();
  const remember=(key,rowStart,textStart)=>blocks.set(key,{rows:rows.slice(rowStart).map((row,index)=>index===0?row.replace(/^<tr\b/,`<tr data-newsletter-layout="${escape(key)}"`):row),text:text.slice(textStart)});
  const articleUrl = (article, index) => {
    const id = article.id || `beitrag-${index + 1}`;
    return readerUrl ? `${readerUrl}#artikel-${encodeURIComponent(id)}` : snapshot.id ? newsletterReaderUrl(snapshot,id,stadiumOrigin) : article.imported ? newsletterArticleUrl(selection,article,stadiumOrigin) : '#artikel-' + encodeURIComponent(id);
  };
  // Keep announcements beside the greeting, independent of sponsor placement.
  const bodyArticles = full ? combined : combined.filter(article => article.kind !== 'event');
  const greetingIndex = bodyArticles.findIndex(article => article.kind === 'board' || /gru[ßs]s?wort|begrüßung|^hallo\b|^willkommen\b/i.test(article.title || ''));
  const announcementsAfter = greetingIndex < 0 ? 0 : greetingIndex;
  const renderAnnouncements = () => {
    if (newsletterLayoutHidden(snapshot,'block:announcements')) return;
    const rowStart=rows.length,textStart=text.length;
    const calendarUrl = 'https://bsvnordstern.de/verein/termine/';
    const safeUrl = value => {
      try { const url = new URL(value); return ['https:','http:'].includes(url.protocol) && !url.username && !url.password ? url.href : calendarUrl; }
      catch { return calendarUrl; }
    };
    const editorialEvents = combined.map((article,index) => ({article,index})).filter(({article}) => article.kind === 'event' && article.event).map(({article,index}) => ({
      ...article.event,title:article.title,source:'editorial',
      image:article.event.image || groupsFor(article).flatMap(group => group.images || []).find(image => /^https?:\/\//.test(image.photo_url || '')),
      url:article.event.source_kind==='club_event'?article.event.url:articleUrl(article,index),draft:preview && !article.imported && article.status !== 'ready',
    }));
    const plan = newsletterEventPlan([...(snapshot.newsletter_calendar?.events || []),...editorialEvents],snapshot.publishes_on,settings);
    const dateLabel = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Europe/Berlin'});
    const dateRange = event => {
      if (event.date === event.end_date) return dateLabel(event.date);
      const first = event.date.slice(0,7) === event.end_date.slice(0,7) ? event.date.slice(-2) + '.' : dateLabel(event.date);
      return `${first}–${dateLabel(event.end_date)}`;
    };
    if (!plan.until && !plan.events.length) return;
    const weeks = settings.eventForecastWeeks === 1 ? 'Die nächste Woche' : `Die nächsten ${settings.eventForecastWeeks} Wochen`;
    const period = !plan.until ? 'Ausgewählte Termine' : settings.selectedEventIds.length
      ? 'Terminausblick und ausgewählte Termine'
      : `${weeks} · ${dateLabel(plan.from)}–${dateLabel(plan.until)}`;
    text.push(plan.until && !settings.selectedEventIds.length
      ? `\nTERMINE IM BLICK · ${settings.eventForecastWeeks} ${settings.eventForecastWeeks === 1 ? 'WOCHE' : 'WOCHEN'}\n${dateLabel(plan.from)} bis ${dateLabel(plan.until)}`
      : `\nTERMINE IM BLICK · ${period}`);
    // Reuse the homepage calendar palette, mapped to the newsletter's types.
    const types = {
      club:{label:'Vereinsveranstaltung',color:'#164f32',soft:'#f4d638',marker:'data-newsletter-club-events'},
      flea:{label:'Flohmarkt',color:'#956315',soft:'#fbe983',marker:'data-newsletter-flea-events'},
      sport:{label:'Sportevent',color:'#8e3e78',soft:'#f3d8eb',marker:'data-newsletter-sport-events'},
    };
    const tiles = plan.events.map(event => {
      const type = types[event.category];
      const url = String(event.url || '').startsWith('blob:') || String(event.url || '').startsWith('#artikel-') ? event.url : safeUrl(event.url);
      const details = [event.time ? `${event.time} Uhr` : '',event.location].filter(Boolean).join(' · ');
      text.push(`${type.label.toUpperCase()}\n${event.title}\n${[dateRange(event),details].filter(Boolean).join(' · ')}\nMehr zum Termin: ${url}`);
      const photo = event.image && /^https?:\/\//.test(event.image.photo_url || '') ? imageSource(event.image,event.title) : '';
      // Percent-encode CSS delimiters in the URL as well as escaping HTML.
      const backgroundUrl = photo.replace(/["'()\\<>\r\n]/g,char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
      const background = photo ? ` background="${escape(photo)}" data-newsletter-event-background` : '';
      const backdrop = photo ? `background-image:linear-gradient(180deg,rgba(9,47,32,.10),rgba(9,47,32,.90)),url('${escape(backgroundUrl)}');background-size:cover;background-position:center;` : '';
      const ink = '#ffffff';
      const panel = photo ? 'padding:7px 9px;background-color:#092f20;background-color:rgba(9,47,32,.82);' : '';
      const draft = event.draft ? ' · Entwurf' : '';
      const content = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="height:116px;table-layout:fixed;"><tr><td valign="top" style="padding:0 0 12px;vertical-align:top;"><span style="display:inline-block;padding:4px 8px;background-color:${photo ? type.color : type.soft};color:${photo ? '#ffffff' : type.color};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:.7px;text-transform:uppercase;">${type.label}${draft}</span></td></tr><tr><td class="newsletter-event-copy" valign="bottom" style="vertical-align:bottom;${panel}"><p style="margin:0 0 4px;color:${ink};font-size:12px;line-height:18px;font-weight:bold;">${escape(dateRange(event))}</p><p style="margin:0;color:${ink};font-size:16px;line-height:22px;font-weight:bold;"><a href="${escape(url)}" target="_blank" rel="noopener" style="color:${ink};text-decoration:none;">${escape(event.title)} ↗</a></p>${details ? `<p style="margin:5px 0 0;color:${ink};font-size:12px;line-height:17px;">${escape(details)}</p>` : ''}</td></tr></table>`;
      // Classic Outlook gets the same image through VML; solid panels preserve
      // readable text when gradients or background pictures are unavailable.
      const outlookStart = photo ? `<!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:400px;"><v:fill type="frame" src="${escape(photo)}" color="#092f20"/><v:textbox inset="14px,14px,14px,14px" style="mso-fit-shape-to-text:true"><![endif]-->` : '';
      const outlookEnd = photo ? '<!--[if gte mso 9]></v:textbox></v:rect><![endif]-->' : '';
      return `<td class="newsletter-event-column" width="50%" valign="top" style="width:50%;padding:6px;vertical-align:top;"><!--newsletter-event:start--><table data-newsletter-event ${type.marker} data-newsletter-event-type="${event.category}" role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;border-top:4px solid ${type.color};"><tr><td class="newsletter-event-tile"${background} bgcolor="${type.color}" style="height:116px;padding:14px;vertical-align:top;background-color:${type.color};${backdrop}">${outlookStart}${content}${outlookEnd}</td></tr></table><!--newsletter-event:end--></td>`;
    });
    const gridRows = [];
    for (let index = 0; index < tiles.length; index += 2) gridRows.push(`<tr>${tiles[index]}${tiles[index + 1] || '<td class="newsletter-event-column newsletter-event-empty" width="50%" aria-hidden="true" style="width:50%;padding:6px;"></td>'}</tr>`);
    const groups = `<table data-newsletter-event-grid role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;table-layout:fixed;margin:6px 0 0;">${gridRows.join('')}</table>`;
    const helpersUrl = 'https://linktr.ee/bsvevents';
    const warning = preview && snapshot.newsletter_calendar?.complete === false ? '<p style="margin:0 0 8px;color:#865700;font-size:12px;">Kalenderabruf unvollständig – bitte die Termine prüfen.</p>' : '';
    const more = plan.total > plan.events.length ? 'Weitere Termine im Kalender →' : 'Zum Vereinskalender →';
    text.push(`${more} ${calendarUrl}`,'BSV-Helferlisten findet ihr immer auf '+helpersUrl);
    rows.push(`<tr><td class="section" data-newsletter-announcements style="padding:20px 40px;background-color:#f3f6f3;border-top:2px solid #f4d638;border-bottom:1px solid #dce4d9;">${warning}<p style="margin:0;color:#17613a;font-size:16px;line-height:22px;font-weight:bold;">Termine im Blick</p><p style="margin:2px 0 0;color:#52665a;font-size:11px;line-height:17px;">${period}</p>${groups}${plan.events.length ? '' : '<p style="margin:12px 0 0;font-size:13px;line-height:20px;">Für diesen Zeitraum sind keine Termine angekündigt.</p>'}<p style="margin:12px 0 0;font-size:12px;line-height:19px;"><a href="${calendarUrl}" target="_blank" rel="noopener" style="color:#17613a;">${more}</a></p><p data-newsletter-helpers style="margin:8px 0 0;padding-top:8px;border-top:1px solid #dce4d9;font-size:12px;line-height:19px;">Mit anpacken? Die aktuellen BSV-Helferlisten findet ihr immer auf <a href="${helpersUrl}" target="_blank" rel="noopener" style="color:#17613a;font-weight:bold;">linktr.ee/bsvevents ↗</a>.</p></td></tr>`);
    remember('block:announcements',rowStart,textStart);
  };
  if (!bodyArticles.length) renderAnnouncements();
  const sponsorArticleCount = bodyArticles.filter(article=>newsletterSponsorsFollowArticle(snapshot,article)).length;
  let youthInBlock = false, sponsorIndex = 0;
  const sponsorPools = snapshot.advertising?.newsletterSponsors;
  for (const [index, article] of bodyArticles.entries()) {
    const articleRowStart=rows.length,articleTextStart=text.length;
    const state = preview && !article.imported && article.status !== 'ready' ? '<p style="color:#865700;font-size:13px;">Entwurf · noch nicht freigegeben</p>' : '';
    const sports = article.kind === 'sports';
    // The compact saved excerpt is only a fallback for an unavailable source.
    const content = (sports && article.sports_body) || article.body || article.excerpt || '';
    const excerpt = full || sports ? content : newsletterWordExcerpt(content, settings.maxWords);
    const truncated = !full && !sports && (excerpt !== content.trim() ||
      (article.imported && !article.body && article.excerpt_truncated === true));
    const blocks = !sports && article.body_format?.length ? editorialBlocks(content,article.body_format,excerpt) : null;
    const plain = blocks ? blocks.map(editorialListText).join('\n') : excerpt;
    const body = sports ? renderNewsletterSports(content) : blocks ? editorialBodyHtml(blocks,escape,linkText) : String(excerpt || '').split(/\n\s*\n/).map(paragraph => `<p style="margin:0 0 16px;font-size:16px;line-height:26px;">${linkText(paragraph)}</p>`).join('');
    const originalIndex = combined.indexOf(article);
    const id = article.id || `beitrag-${originalIndex + 1}`;
    const url = articleUrl(article,originalIndex);
    const subtitle = article.subtitle?.trim();
    const subheading = subtitle ? `<p data-newsletter-subtitle style="margin:0 0 20px;padding:2px 0 2px 14px;border-left:4px solid #f4d638;color:#193c2c;font-size:20px;line-height:28px;font-weight:bold;">${escape(subtitle)}</p>` : '';
    text.push(`\n${article.imported ? 'AUS DEM STADIONHEFT · ' + selection.title + '\n\n' : ''}${article.title}\n${subtitle ? subtitle + '\n' : ''}${article.author ? article.author + '\n' : ''}\n${plain || ''}${truncated ? '\n\nWeiterlesen: ' + url : ''}`);
    const portraits = renderPortraits(article.people);
    const photos = renderPhotos(article,id,url);
    const button = truncated ? `<p data-newsletter-read-more style="margin:0 0 20px;font-size:16px;line-height:26px;"><a href="${escape(url)}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 20px;background-color:#17613a;color:#ffffff;font-weight:bold;text-decoration:none;border-radius:4px;">Weiterlesen →</a></p>` : '';
    const copy = `<div data-newsletter-text>${body}${button}</div>${photos}`;
    const articleLayout = portraits ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;"><tr><td class="newsletter-portrait-column" width="112" valign="top" style="width:112px;vertical-align:top;">${portraits}</td><td class="newsletter-portrait-gap" width="20" style="width:20px;font-size:0;">&nbsp;</td><td class="newsletter-copy-column" data-newsletter-copy valign="top" style="vertical-align:top;">${copy}</td></tr></table>` : `<div data-newsletter-copy>${copy}</div>`;
    const source = article.imported ? `<p style="margin:0 0 12px;color:#17613a;font-size:12px;line-height:18px;font-weight:bold;">AUS DEM STADIONHEFT · ${escape(selection.title)}</p>` : '';
    rows.push(`<tr><td class="section" id="artikel-${escape(id)}" ${article.imported ? `data-newsletter-excerpt="${escape(id)}"` : 'data-newsletter-article'} style="padding:36px 40px;background-color:${index % 2 ? '#edf0e9' : '#ffffff'};">${source}${state}<h2 style="margin:0 0 ${subtitle ? 10 : 18}px;color:#17613a;font-size:28px;line-height:34px;">${escape(article.title)}</h2>${subheading}${article.author ? `<p style="font-size:13px;">${escape(article.author)}</p>` : ''}${articleLayout}</td></tr>`);
    remember(article.layoutKey,articleRowStart,articleTextStart);
    if (index === announcementsAfter) renderAnnouncements();
    if (!newsletterSponsorsFollowArticle(snapshot,article)) continue;
    const position = sponsorIndex++;
    youthInBlock ||= newsletterYouthArticle(article);
    // A final single youth article also receives its youth partner block.
    if ((position + 1) % 2 === 0 || position === sponsorArticleCount - 1 && youthInBlock) {
      const slot = youthInBlock ? 'youth' : 'general';
      youthInBlock = false;
      const sponsorKey = `sponsor:group-${Math.floor(position / 2)}`;
      if (newsletterLayoutHidden(snapshot,sponsorKey)) continue;
      const sponsorRowStart=rows.length,sponsorTextStart=text.length;
      const sponsors = newsletterSponsorSelection(sponsorPools?.[slot], `${snapshot.id}:${Math.floor(position / 2)}:${slot}`);
      if (!preview && sponsorPools && sponsors.length < 4) throw new Error(`Für diesen Block werden vier freigegebene ${slot === 'youth' ? 'Jugendsponsoren' : 'Sponsoren'} benötigt. Bitte die Zuordnungen prüfen.`);
      if (sponsors.length) {
        const heading = slot === 'youth' ? 'Danke an unsere Jugendsponsoren' : 'Danke an unsere Sponsoren';
        const cells = sponsors.map(sponsor => {
          const website = /^https?:\/\//i.test(sponsor.website || '') ? sponsor.website : 'https://bsvnordstern.de/werbepartner';
          const logo = /^https:\/\//i.test(sponsor.logo || '') ? `<img src="${escape(sponsor.logo)}" alt="${escape(sponsor.name)}" width="128" style="display:block;width:100%;max-width:128px;height:auto;max-height:80px;object-fit:contain;margin:0 auto 10px;border:0;" />` : '';
          return `<td width="25%" align="center" bgcolor="#ffffff" style="padding:12px 8px;background:#ffffff;vertical-align:middle;"><a href="${escape(website)}" target="_blank" rel="noopener noreferrer" title="${escape(sponsor.name)}" aria-label="${escape(sponsor.name)}" style="display:block;color:#17613a;font-size:13px;text-decoration:none;">${logo}<span style="display:block;max-width:128px;margin:0 auto;font-size:11px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escape(sponsor.name)}</span></a></td>`;
        });
        rows.push(`<tr><td data-newsletter-sponsors="${slot}" bgcolor="#ffffff" style="padding:24px 0;background:#ffffff;border-bottom:1px solid #dce4d9;"><h3 style="margin:0 24px 16px;color:#17613a;font-size:18px;text-align:center;">${heading}</h3><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="table-layout:fixed;border-collapse:collapse;background:#ffffff;"><tr>${cells.join('')}</tr></table></td></tr>`);
        text.push('\n' + heading.toUpperCase() + '\n' + sponsors.map(sponsor => `${sponsor.name}: ${sponsor.website || 'https://bsvnordstern.de/werbepartner'}`).join('\n'));
      } else if (preview && sponsorPools) {
        rows.push(`<tr><td class="section" style="padding:24px 40px;color:#865700;">Keine freigegebenen ${youthInBlock ? 'Jugendsponsoren' : 'Sponsoren'} für diesen Block verfügbar.</td></tr>`);
      }
      remember(sponsorKey,sponsorRowStart,sponsorTextStart);
    }
  }
  // Only published Club Suite editions belong here. Use publication dates
  // instead of editable issue titles so later draft changes stay out of the mail.
  const stadiumRowStart=rows.length,stadiumTextStart=text.length;
  const showStadium = !newsletterLayoutHidden(snapshot,'block:stadium');
  const published = showStadium ? publishedNewsletterStadiumIssues(stadiumIssues) : [];
  if (showStadium && settings.stadiumIssue && stadiumCover?.id !== settings.stadiumIssue) throw new Error('Bitte das gewählte Stadionheft erneut für die Newsletter-Vorschau laden.');
  const coverUrl = showStadium ? stadiumCover?.url || '' : '';
  const suiteCoverUrl = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(stadiumCover?.id || '') && Number.isInteger(stadiumCover.version) && stadiumCover.version > 0 ? `${stadiumOrigin}/stadionheft/${stadiumCover.id}?version=${stadiumCover.version}` : '';
  const previewCover = snapshot.demo && preview && (/^https?:\/\//.test(stadiumCover?.photo_url || '') || /^data:image\/(jpeg|png|webp);base64,/.test(stadiumCover?.photo_url || ''));
  const coverMarkup = coverUrl && coverUrl === suiteCoverUrl && (durableNewsletterPhoto(stadiumCover) || previewCover)
    ? `<p data-newsletter-stadium-cover style="margin:0 0 16px;"><a href="${escape(coverUrl)}" target="_blank" rel="noopener" style="display:inline-block;color:#17613a;">${imageMarkup(stadiumCover,stadiumCover.alt,220)}</a></p><p style="margin:0 0 24px;font-size:16px;line-height:24px;"><a href="${escape(coverUrl)}" target="_blank" rel="noopener" style="color:#17613a;font-weight:bold;">${escape(stadiumCover.title || 'Aktuelles Stadionheft')} ansehen →</a></p>` : '';
  const magazineLinks = published.map(issue => ({
    title: `Stadionheft · veröffentlicht am ${new Date(issue.published_at).toLocaleDateString('de-DE', {timeZone:'Europe/Berlin'})}`,
    url: `https://suite.bsvnordstern.de/stadionheft/${issue.id}`,
  }));

  if (coverMarkup || magazineLinks.length) rows.push(`<tr><td class="section" data-newsletter-stadium-magazines style="padding:36px 40px;background-color:#edf0e9;"><p style="margin:0 0 12px;color:#17613a;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:2px;">NORDSTERN NEWS</p><h2 style="margin:0 0 18px;color:#17613a;font-size:28px;line-height:34px;">Unsere Stadionhefte</h2><p style="margin:0 0 20px;font-size:16px;line-height:26px;">Mannschaften, Menschen und Geschichten aus dem Vereinsleben: Hier geht es zu unseren digitalen Stadionheften.</p>${coverMarkup}${magazineLinks.map(link => `<p style="margin:0 0 16px;font-size:16px;line-height:26px;"><a href="${escape(link.url)}" style="color:#17613a;font-weight:bold;">${escape(link.title)} →</a></p>`).join('')}</td></tr>`);
  if (coverMarkup || magazineLinks.length) text.push('\nNORDSTERN NEWS · UNSERE STADIONHEFTE\n\nMannschaften, Menschen und Geschichten aus dem Vereinsleben: Hier geht es zu unseren digitalen Stadionheften.\n\n' + magazineLinks.map(link => `${link.title}: ${link.url}`).join('\n'));
  if (coverMarkup) text.push('Cover des aktuellen Stadionhefts: ' + stadiumCover.photo_url + '\nStadionheft öffnen: ' + coverUrl);
  remember('block:stadium',stadiumRowStart,stadiumTextStart);
  for (const block of snapshot.newsletter_settings?.banners || []) {
    const banner = renderNewsletterBanner(block,escape,{assetOrigin:stadiumOrigin});
    const rowStart=rows.length,textStart=text.length;
    rows.push(`<tr><td class="section" style="padding:18px 40px;background-color:#ffffff;">${banner.html}</td></tr>`);
    text.push(...banner.text);
    remember('banner:'+block.id,rowStart,textStart);
  }
  const unsubscribeUrl = preview ? unsubscribePreviewUrl : NEWSLETTER_UNSUBSCRIBE_LINK;
  const footerText='\nBSV Nordstern e.V. Radolfzell\nSchlesierstraße 43 · 78315 Radolfzell\ninfo@bsvnordstern.de\nImpressum https://bsvnordstern.de/impressum\nDatenschutz https://bsvnordstern.de/datenschutz\nNewsletter abmelden: ' + unsubscribeUrl;
  text.push(footerText);
  const ribbon = suiteBrandRibbon(snapshot.brand?.color_scheme || SUITE_BRAND_DEFAULT);
  const colors = snapshot.brand?.color_scheme ? suiteBrandColors(snapshot.brand.color_scheme) : SUITE_BRAND_DEFAULT;
  const hero=suiteBrandBackgroundText(colors);
  const theme = suiteBrandTheme(snapshot.brand?.theme_key || 'football');
  const neutral=suiteBrandPalette(colors)?.key==='bsv_white';
  const headerColors=neutral ? BSV_LIGHT_HEADER : theme==='christmas' ? BSV_CHRISTMAS_HEADER : BSV_EMAIL_HEADER;
  if(!newsletterLayoutHidden(snapshot,'sponsor:club')&&!rows.some(row=>row.includes('data-newsletter-sponsors'))){const rowStart=rows.length,textStart=text.length;const partners=newsletterSponsorSelection(sponsorPools?.general,`${snapshot.id}:footer:general`);if(partners.length){const footer=buildClubSponsorFooter(partners.map(p=>({...p,width:112,height:64,website:p.website||'https://bsvnordstern.de/werbepartner'})),{whiteBackground:true});rows.push(footer.html);text.push(footer.text);}remember('sponsor:club',rowStart,textStart);}
  const planned=newsletterLayout(snapshot,{full,includeStadium:Boolean(coverMarkup || magazineLinks.length)});
  const ordered=planned.map(item=>blocks.get(item.layoutKey)).filter(Boolean);
  rows.splice(0,rows.length,...ordered.flatMap(block=>block.rows));
  text.splice(textPrefixCount,text.length-textPrefixCount,...ordered.flatMap(block=>block.text),footerText);
  const values = {
    EMAIL_CSS:BSV_EMAIL_CSS,
    BRAND_RIBBON:ribbon.length ? `<tr data-brand-ribbon><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${ribbon.map(color=>`<td bgcolor="${color}" width="16.666%" height="8" style="height:8px;font-size:0;line-height:0;background-color:${color};">&nbsp;</td>`).join('')}</tr></table></td></tr>` : '',
    TITLE:escape(title), PREHEADER:escape(preheader), EDITION:escape(['BSV Nordstern Radolfzell',edition].filter(Boolean).join(' · ')),
    BRAND:settings.showName && settings.name ? `<p class="newsletter-brand" style="margin:0 0 8px;color:${headerColors.accent};font-size:22px;line-height:28px;font-weight:bold;letter-spacing:1px;">✦ ${escape(settings.name)}</p>` : '',
    KICKER:settings.showKicker && settings.kicker ? `<p style="margin:0 0 18px;color:${headerColors.accent};font-size:12px;line-height:18px;font-weight:bold;letter-spacing:2px;">${escape(settings.kicker)}</p>` : '',
    HEADLINE:settings.showHeadline && settings.headline ? `<h1 class="event-header-title headline" style="margin:0 0 14px;color:${headerColors.ink};font-size:34px;line-height:1.15;letter-spacing:-1px;overflow-wrap:anywhere;">${escape(settings.headline)}</h1>` : '',
    INTRO:settings.showIntro && settings.intro ? `<p style="margin:0;color:${headerColors.ink};font-size:17px;line-height:27px;">${escape(settings.intro).replaceAll('\n','<br />')}</p>` : '',
    THEME_IMAGE:theme==='football'?'':`<tr><td align="center" style="padding:20px;background:#edf0e9;"><img src="https://suite.bsvnordstern.de/brand/themes/${theme}-v${BRAND_THEME_VERSIONS[theme]}.png" alt="Saisonale BSV-Illustration" height="220" style="display:block;height:220px;max-width:100%;object-fit:contain;"></td></tr>`,
    THEME_CAPTION:theme==='girls_day'?`<p style="margin:24px 0 4px;color:${headerColors.ink};font:italic bold 28px Georgia,serif;">Girls’ Day</p><p style="margin:0;color:${headerColors.muted};font-size:11px;line-height:16px;">KI-generierte Illustration · fiktive Fußballerinnen</p>`:'',
    UNSUBSCRIBE_URL:escape(unsubscribeUrl),
    CONTENT:rows.join('\n'),
  };
  const palette = {'#092f20':colors.background,'#17613a':colors.panel,'#f4d638':colors.accent,'#edf0e9':colors.surface,'#193c2c':colors.ink,'#d7e5dc':colors.muted,'#c1d2c6':colors.muted,'#dce4d9':colors.muted};
  const rgba = [1,3,5].map(i=>parseInt(colors.background.slice(i,i+2),16)).join(',');
  const shell = theme === 'football' ? template : template.replaceAll('https://bsvnordstern.de/images/fussball/teams-schuss.webp',`https://suite.bsvnordstern.de/brand/themes/${theme}-v${BRAND_THEME_VERSIONS[theme]}.png`);
  const readableShell=shell.replace(/(?<!-)color:#ffffff;/g,`color:${hero.ink};`).replaceAll('color:#d7e5dc;',`color:${hero.muted};`).replaceAll('color:#c1d2c6;',`color:${hero.muted};`).replaceAll('color:#f4d638;',`color:${hero.accent};`);
  const generated = readableShell.replace(/\{\{(EMAIL_CSS|TITLE|PREHEADER|EDITION|BRAND|KICKER|HEADLINE|INTRO|CONTENT|UNSUBSCRIBE_URL|BRAND_RIBBON|THEME_CAPTION|THEME_IMAGE)\}\}/g, (_, key) => values[key]);
  const html = snapshot.brand?.color_scheme ? generated
    .replace(/(style=")(.*?)(")/g,(_,open,style,close)=>open+style.replace(/#[0-9a-f]{6}/gi,hex=>palette[hex.toLowerCase()]||hex).replaceAll('rgba(9,47,32,',`rgba(${rgba},`)+close)
    .replace(/bgcolor="#092f20"/g,`bgcolor="${colors.background}"`) : generated;

  const headerPattern=/<!--newsletter-header:start-->[\s\S]*?<!--newsletter-header:end-->/;
  const metadata=`<p style="margin:0 0 14px;color:${headerColors.muted};font-size:12px;line-height:20px;">${values.EDITION}</p>`+values.KICKER;
  const header=bsvEmailHeader({colors:headerColors,width:960,gutter:'28px',compact:Boolean(values.BRAND) || !values.HEADLINE,
    contentHtml:values.BRAND || values.HEADLINE,
    followingHtml:metadata+(values.BRAND ? values.HEADLINE : '')+values.INTRO+values.THEME_CAPTION,
  });
  const emailHtml=html.replace(headerPattern,()=>`<!--newsletter-header:start-->${header}<!--newsletter-header:end-->`);
  // Calendar tiles and user-selected banner colors are independent of the shell palette.
  const fixedPattern = /<!--newsletter-(event|banner):start-->[\s\S]*?<!--newsletter-\1:end-->/g;
  const fixedTiles = [...generated.matchAll(fixedPattern)].map(match => match[0]);
  let tileIndex = 0;
  const readableHtml=neutral?emailHtml.replace(/style="([^"]*)"/g,(attribute,style)=>{
    if(!new RegExp('background(?:-color)?:'+colors.accent+'(?:;|$)','i').test(style))return attribute;
    return 'style="'+style.replace(new RegExp('(?<!-)color:'+colors.ink+';','gi'),'color:'+suiteBrandTextOn(colors.accent,colors.ink)+';')+'"';
  }):emailHtml;
  const finalHtml = readableHtml.replace(fixedPattern,() => fixedTiles[tileIndex++]);
  return { html:neutral ? adaptLightNewsletterHeader(finalHtml) : finalHtml, text: text.join('\n\n'), subject: title, preheader };
}

// Keep the solid table cell behind the transparent artwork so clients that
// recolor only HTML can adapt the background along with the live text.
const lightHeaderDarkStyles = prefix => `
  ${prefix}.newsletter-light-header { background-color:#102e22 !important; color:#f6faf7 !important; border-bottom-color:#94cda8 !important; }
  ${prefix}.newsletter-light-header p, ${prefix}.newsletter-light-header h1 { color:#f6faf7 !important; }
  ${prefix}.newsletter-light-header .newsletter-brand { color:#bde8cc !important; }
`;

// Also works on the archived v1 markup. Only touch the presentation before
// the gutter, never the editorial content, the logo, or the rest of the mail.
export function adaptLightNewsletterHeader(html) {
  const start='<!--newsletter-header:start--><tr data-bsv-email-header>';
  const position=html.indexOf(start);
  if (position<0 || !html.includes('</style>')) return html;
  const end=html.indexOf('<td class="event-header-gutter"',position);
  if (end<0 || end-position>2048) return html;
  const opening=html.slice(position+start.length,end);
  const image=[BSV_LIGHT_HEADER_V1_IMAGE,BSV_LIGHT_HEADER.image].find(url=>
    opening.startsWith(`<td bgcolor="#ffffff" background="${url}"`));
  if (!image) return html;
  const background=opening.match(/background-image:[^"]+?background-repeat:no-repeat;/)?.[0];
  const table='<table role="presentation" width="100%" cellspacing="0" cellpadding="0">';
  if (!background || !opening.includes(table)) return html;
  const layered=opening.replace(` background="${image}"`,' class="newsletter-light-header"')
    .replace(background,'')
    .replace(table,`${table.slice(0,-1)} background="${image}" style="${background}">`)
    .replaceAll(image,BSV_LIGHT_HEADER.image);
  const styles=`@media (prefers-color-scheme: dark) {${lightHeaderDarkStyles('')}}
    ${lightHeaderDarkStyles('[data-ogsc] ')}`;
  return html.slice(0,position).replace('</style>',styles+'</style>')+start+layered+html.slice(end);
}

export function renderNewsletterReader(snapshot, template, options = {}) {
  // Reuse the mail design, showing complete text without editor or reader controls.
  return renderEditorialNewsletter(snapshot, template, {...options, preview:true, full:true}).html;
}

export function renderNewsletterHeader(snapshot,template) {
  const html=renderEditorialNewsletter({...snapshot,articles:[],newsletter_selection:null,advertising:null,newsletter_calendar:null,newsletter_stadium_cover:null,newsletter_settings:{...newsletterDefaults(snapshot),stadiumIssue:''}},template,{preview:true,stadiumCover:null}).html;
  const head=html.slice(0,html.indexOf('<body'));
  const header=html.match(/<!--newsletter-header:start-->[\s\S]*?<!--newsletter-header:end-->/)?.[0];
  if(!header)throw new Error('Der Newsletter-Header konnte nicht geladen werden.');
  return head+'<body style="margin:0;background:#edf0e9;font-family:Arial,Helvetica,sans-serif;"><table role="presentation" width="100%" style="max-width:960px;margin:0 auto;">'+header+'</table></body></html>';
}
