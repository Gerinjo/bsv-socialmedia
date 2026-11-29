// Read the published homepage calendar so both channels use the same event list,
// including its recurrence expansion, cancellations and Berlin time formatting.
export const NEWSLETTER_CALENDAR_URL = 'https://bsvnordstern.de/verein/termine/';

export function parseNewsletterCalendar(html, load) {
  const $ = load(html);
  const root = $('main .calendar-content');
  if (!root.length || root.find('.empty').text().includes('gerade nicht erreichbar')) {
    throw new Error('Der Vereinskalender konnte nicht gelesen werden. Bitte die Vorschau erneut öffnen.');
  }
  const events = root.find('[data-calendar-event]').map((index, node) => {
    const card = $(node);
    const displayedDate = card.find('time b').text().trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    const date = displayedDate ? `${displayedDate[3]}-${displayedDate[2]}-${displayedDate[1]}` : '';
    const title = card.find('h3').text().trim();
    if (!title || !date || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) {
      throw new Error('Ein Vereinstermin enthält ungültige Angaben. Bitte den Homepage-Kalender prüfen.');
    }
    const meta = card.find('.event-meta').text().trim();
    const time = meta.startsWith('Ganztägig') ? '' : meta.match(/\b([0-2]\d:[0-5]\d)/)?.[1] || '';
    const image = card.find('img').first();
    const photoUrl = image.attr('src');
    return {
      id:`${card.attr('data-calendar-source')}:${date}:${index}`, title, date, time,
      location:card.find('.location').text().replace(/^\s*⌖\s*/, '').trim(),
      description:card.find('.description').text().replace(/\s+/g,' ').trim(),
      sourceId:card.attr('data-calendar-source') || '', source:card.find('.event-source').text().trim(), url:NEWSLETTER_CALENDAR_URL,
      ...(photoUrl && /^https:\/\//.test(photoUrl) ? {image:{photo_url:photoUrl,alt:image.attr('alt') || title}} : {}),
    };
  }).get();
  return {sourceUrl:NEWSLETTER_CALENDAR_URL,complete:!$('.calendar-warning').length,events};
}

export async function loadNewsletterCalendar({load,fetcher=fetch}) {
  const response = await fetcher(NEWSLETTER_CALENDAR_URL,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Der Vereinskalender ist gerade nicht erreichbar. Bitte die Vorschau erneut öffnen.');
  const html = await response.text();
  if (html.length > 2000000) throw new Error('Die Kalenderantwort ist zu groß. Bitte den Homepage-Kalender prüfen.');
  return parseNewsletterCalendar(html,load);
}
