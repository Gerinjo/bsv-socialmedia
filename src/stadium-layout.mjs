const stadiumBlocks = [
  {key:'block:calendar', type:'calendar', title:'Termine im Blick', category:'Vereinskalender'},
  {key:'block:sponsors', type:'sponsors', title:'Sponsorenanzeigen', category:'Anzeigen'},
  {key:'block:contacts', type:'contacts', title:'Kontakte & Ansprechpersonen', category:'Vereinsverzeichnis'},
];

export const stadiumArticleKey = article => `article:${article.id}`;

export function stadiumLayoutSettings(issue) {
  return {order:[], hidden:[], eventForecastWeeks:4, eventLimit:4, ...issue.stadium_layout};
}

export function normalizeStadiumLayout(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Bitte die Angaben zum Heftlayout prüfen.');
  const {order = [], hidden = [], eventForecastWeeks = 4, eventLimit = 4} = value;
  for (const keys of [order, hidden]) {
    if (!Array.isArray(keys) || keys.length > 500 || new Set(keys).size !== keys.length || keys.some(key => typeof key !== 'string' || !/^(?:article:[a-zA-Z0-9_-]{1,100}|block:(?:calendar|sponsors|contacts))$/.test(key))) {
      throw new Error('Bitte die Reihenfolge und Sichtbarkeit der Heftblöcke prüfen.');
    }
  }
  if (!Number.isInteger(eventForecastWeeks) || eventForecastWeeks < 1 || eventForecastWeeks > 12) throw new Error('Bitte einen Terminausblick zwischen 1 und 12 Wochen eingeben.');
  if (!Number.isInteger(eventLimit) || eventLimit < 1 || eventLimit > 10) throw new Error('Bitte eine Terminanzahl zwischen 1 und 10 eingeben.');
  return {order:[...order], hidden:[...hidden], eventForecastWeeks, eventLimit};
}

export function saveStadiumLayoutSettings(issue, submitted, articles) {
  const settings = normalizeStadiumLayout(submitted);
  const existing = stadiumLayoutSettings(issue);
  const available = new Set([...stadiumBlocks.map(block => block.key), ...articles.map(stadiumArticleKey)]);
  for (const field of ['order', 'hidden']) {
    const savedKeys = new Set(existing[field]);
    if (settings[field].some(key => !available.has(key) && !savedKeys.has(key))) throw new Error('Ein Heftblock ist nicht mehr verfügbar. Bitte die Ausgabe neu laden.');
    settings[field] = settings[field].filter(key => available.has(key));
  }
  return settings;
}

export const stadiumBlockHidden = (issue, type) => issue.stadium_layout?.hidden?.includes(`block:${type}`) ?? false;

export function stadiumVisibleArticles(issue, articles) {
  const hidden = new Set(issue.stadium_layout?.hidden);
  return articles.filter(article => !hidden.has(stadiumArticleKey(article)));
}

export function stadiumCompactSport(article, slug = article.team_slug) {
  return article.kind === 'sports' && (String(article.body || '').startsWith('SPORT KOMPAKT · ') ||
    /\bu(?:19|18|17|16|15|14|13|12)\b|\b[a-d](?:[1-9])?[- ](?:jugend|junior)/i.test(`${slug || ''} ${article.title || ''}`));
}

export function stadiumLayoutEntries(issue, articles = issue.articles || [], teams = []) {
  const settings = stadiumLayoutSettings(issue);
  const hidden = new Set(settings.hidden);
  const slugById = new Map(teams.map(team => [team.id, team.slug]));
  const rank = article => {
    const slug = article.team_slug || slugById.get(article.team_id) || '';
    if (article.kind === 'board') return 0;
    if (stadiumCompactSport(article, slug)) return 9;
    const senior = /^(herren|frauen)-[12]$/.exec(slug)?.[1];
    if (senior && ['coach','sports'].includes(article.kind)) return (senior === 'herren' ? 2 : 4) + (article.kind === 'sports' ? 1 : 0);
    if (['free','event'].includes(article.kind)) return 7;
    if (article.kind === 'youth' || article.kind === 'coach' && /^(?:u(?:1[2-9])|[a-d][-123])/.test(slug)) return 8;
    return 6;
  };
  const labels = {board:'Grußwort', youth:'Jugend', coach:'Trainergrußwort', sports:'Sportübersicht', free:'Freier Beitrag', event:'Veranstaltung'};
  const entries = articles.filter(article => article.status !== 'waived').map(article => ({
    key:stadiumArticleKey(article), type:'article', title:article.title, category:labels[article.kind] || 'Beitrag',
    articleId:article.id, status:article.status, rank:rank(article),
  }));
  const defaults = [...entries, ...stadiumBlocks.map((block, index) => ({...block, rank:[1,10,11][index]}))].sort((a,b) => a.rank - b.rank);
  const positions = new Map(settings.order.map((key,index) => [key,index]));
  return defaults.sort((a,b) => (positions.get(a.key) ?? positions.size) - (positions.get(b.key) ?? positions.size))
    .map(({rank: _rank, ...entry}) => ({...entry, hidden:hidden.has(entry.key)}));
}
