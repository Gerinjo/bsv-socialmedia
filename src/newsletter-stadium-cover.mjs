export const NEWSLETTER_STADIUM_ORIGIN = 'https://suite.bsvnordstern.de';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Migrate the old website slugs to the latest internal edition. An unavailable
// internal selection is kept explicit and never silently replaced.
export function normalizeNewsletterStadiumIssue(value = '') {
  if (typeof value !== 'string') throw new Error('Bitte ein Stadionheft aus der Club Suite auswählen.');
  if (/^\d{4}-\d{2}-ausgabe-\d+$/.test(value)) return '';
  if (value && !uuid.test(value)) throw new Error('Bitte ein Stadionheft aus der Club Suite auswählen.');
  return value;
}

export function newsletterStadiumUrl(id,version,origin=NEWSLETTER_STADIUM_ORIGIN) {
  return `${origin}/stadionheft/${id}?version=${version}`;
}

export function newsletterStadiumArchive(publications,origin=NEWSLETTER_STADIUM_ORIGIN) {
  const latest = new Map();
  for (const publication of publications || []) {
    const {issue_id,issue_version,published_at,snapshot} = publication;
    if (!uuid.test(issue_id || '') || !Number.isInteger(issue_version) || issue_version < 1 || !published_at || !Number.isFinite(Date.parse(published_at)) || snapshot?.kind !== 'stadium') continue;
    if (snapshot.id && snapshot.id !== issue_id) continue;
    const prior = latest.get(issue_id);
    if (!prior || issue_version > prior.issue_version) latest.set(issue_id,publication);
  }
  return [...latest.values()].sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)||a.issue_id.localeCompare(b.issue_id)).map(({issue_id,issue_version,published_at,snapshot})=>({
    id:issue_id,version:issue_version,published_at,
    title:snapshot.title || 'Stadionheft',date:snapshot.publishes_on || published_at.slice(0,10),
    url:newsletterStadiumUrl(issue_id,issue_version,origin),
  }));
}

export function selectNewsletterStadiumCover(covers,stadiumIssue='') {
  const id=normalizeNewsletterStadiumIssue(stadiumIssue);
  if (!id) return covers[0] || null;
  const selected=covers.find(cover=>cover.id===id);
  if (!selected) throw new Error('Das gewählte Stadionheft ist nicht als veröffentlichte Ausgabe in der Club Suite verfügbar. Bitte die Auswahl prüfen.');
  return selected;
}
