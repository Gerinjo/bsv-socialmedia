export const NEWSLETTER_STADIUM_ARCHIVE = 'https://bsvnordstern.de/media/stadionheft/';

// The public archive provides complete cover pages, rather than the separate
// background photo uploaded for a Suite edition's cover design.
export function parseNewsletterStadiumArchive(html,load) {
  const $ = load(html);
  const covers = $('main .archive .issue').map((index,node) => {
    const issue=$(node),date=issue.find('time').attr('datetime') || '';
    const image=issue.find('.cover img').first();
    let photo_url=new URL(image.attr('src') || '',NEWSLETTER_STADIUM_ARCHIVE).href;
    // The website's build rewrites images to WebP derivatives. Use the stable
    // original cover for email clients, including older Outlook versions.
    const optimized=photo_url.match(/^https:\/\/bsvnordstern\.de\/images\/optimized\/(stadionheft\/[^/?#]+\.(jpe?g|png|webp))\.w\d+\.webp$/i);
    if (optimized) photo_url='https://bsvnordstern.de/images/'+optimized[1];
    const url=new URL(issue.find('a.read').attr('href') || '',NEWSLETTER_STADIUM_ARCHIVE).href;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date ||
      !/^https:\/\/bsvnordstern\.de\/images\/stadionheft\/[^?#]+\.(jpe?g|png|webp)$/i.test(photo_url) ||
      !/^https:\/\/bsvnordstern\.de\/media\/stadionheft\/[a-z0-9-]+\/?$/.test(url)) return null;
    return {slug:new URL(url).pathname.split('/').filter(Boolean).at(-1),photo_url,alt:image.attr('alt') || 'Cover des Stadionhefts',url,date,
      title:[issue.find('h3').text().trim(),issue.find('.season').text().trim()].filter(Boolean).join(' · ')};
  }).get().filter(Boolean).sort((a,b) => b.date.localeCompare(a.date) || b.url.localeCompare(a.url));
  if (!covers.length) throw new Error('Das aktuelle Stadionheft-Cover konnte nicht aus dem Homepage-Archiv geladen werden. Bitte die Vorschau erneut öffnen.');
  return covers;
}

export function selectNewsletterStadiumCover(covers,stadiumIssue='') {
  if (typeof stadiumIssue!=='string' || stadiumIssue.length>100 || stadiumIssue && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stadiumIssue)) throw new Error('Bitte ein gültiges Stadionheft auswählen.');
  const selected=stadiumIssue ? covers.find(cover=>cover.slug===stadiumIssue) : covers[0];
  if (!selected) throw new Error('Das gewählte Stadionheft ist nicht mehr im Homepage-Archiv verfügbar. Bitte die Auswahl prüfen.');
  return selected;
}

export function parseNewsletterStadiumCover(html,load,stadiumIssue='') {
  return selectNewsletterStadiumCover(parseNewsletterStadiumArchive(html,load),stadiumIssue);
}

export async function loadNewsletterStadiumArchive({load,fetcher=fetch}) {
  const response=await fetcher(NEWSLETTER_STADIUM_ARCHIVE,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Das Stadionheft-Archiv ist gerade nicht erreichbar. Bitte die Vorschau erneut öffnen.');
  const html=await response.text();
  if (html.length>2000000) throw new Error('Die Antwort des Stadionheft-Archivs ist zu groß.');
  return parseNewsletterStadiumArchive(html,load);
}

export async function loadNewsletterStadiumCover({load,fetcher=fetch,stadiumIssue=''}) {
  return selectNewsletterStadiumCover(await loadNewsletterStadiumArchive({load,fetcher}),stadiumIssue);
}
