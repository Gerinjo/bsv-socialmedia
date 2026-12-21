import { editorialBlocks } from './editorial-format.mjs';
import {suiteBrandColors,suiteBrandRibbon,suiteBrandPalette,suiteBrandTextOn} from './suite-brand.mjs';
import { stadiumReaderAssets } from "./stadium-reader-assets.mjs";
import {stadiumArticleKey, stadiumBlockHidden, stadiumCompactSport, stadiumLayoutEntries, stadiumLayoutSettings, stadiumVisibleArticles} from './stadium-layout.mjs';
import {BSV_CHRISTMAS_HEADER,BSV_CHRISTMAS_HEADER_SVG,BSV_LIGHT_HEADER,BSV_LIGHT_HEADER_SVG} from './christmas-header.mjs';
export function renderEditorialMagazine(snapshot, preview = true) {
  const layout = stadiumLayoutSettings(snapshot);
  const hidden = new Set(layout.hidden);
  const customLayout = layout.order.length > 0;
  snapshot = {...snapshot, articles: stadiumVisibleArticles(snapshot,snapshot.articles).filter(article => article.status !== 'waived' && (article.kind !== 'coach' || article.status === 'ready' && article.body?.trim()))};
  const safeJson = (value) =>
    JSON.stringify(value)
      .replaceAll("<", "\\u003c")
      .replaceAll("\u2028", "\\u2028")
      .replaceAll("\u2029", "\\u2029");
  const contacts = snapshot.contacts || stadiumReaderAssets.contacts;
  const teamWebsite = slug => contacts.teams[slug] || null;
  const personWebsite = (name, slug) => {
    const groups = contacts.groups;
    const match = (slug ? groups.filter(group => group.teamSlug === slug) : groups).flatMap(group => group.people).find(person => person.name === name);
    return (match || groups.flatMap(group => group.people).find(person => person.name === name))?.websiteUrl || null;
  };
  const image = String(snapshot.cover_url || "");
  const validImage =
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) ||
    /^https:\/\//.test(image);
  const year = Number(snapshot.publishes_on.slice(0, 4)),
    seasonStart =
      Number(snapshot.publishes_on.slice(5, 7)) >= 7 ? year : year - 1;
  const labels = {
    board: "Vorstandschaft",
    youth: "Jugendleitung",
    coach: "Trainerteam",
    sports: "Tabelle & Spielplan",
    free: "Vereinsleben",
    event: "Veranstaltungen",
  };
  // Older issues may predate automatic youth approval. Their layout still
  // follows the team's age group, independently of the stored approval flag.
  const articles = snapshot.articles.map((article) => ({
    id: article.id,
    kind: article.kind,
    teamSlug: article.team_slug || null,
    websiteUrl: teamWebsite(article.team_slug),
    category: article.event
      ? [
          new Date(`${article.event.date}T12:00:00Z`).toLocaleDateString(
            "de-DE",
          ),
          article.event.time,
        ]
          .filter(Boolean)
          .join(" · ")
      : labels[article.kind] || "Vereinsleben",
    title: article.title,
    subtitle: article.subtitle || "",
    lead: article.event
      ? [article.event.date, article.event.time, article.event.location]
          .filter(Boolean)
          .join(" · ")
      : "",
    author: article.author || "",
    automaticSports: Boolean(article.automatic_sports),
    compactSports: stadiumCompactSport(article),
    approved: article.status === "ready",
    hasContent: Boolean(article.body?.trim()),
    blocks: article.kind === 'sports' ? [{ type: 'sports-overview', wide: true, text: String(article.body || 'Noch keine Sportdaten abgerufen.'), compact: stadiumCompactSport(article) }] :
      article.body_format?.length && article.body?.trim() ? editorialBlocks(article.body,article.body_format) :
      String(article.body || "Noch kein Beitrag eingegeben.")
      .split(/\n\s*\n/)
      .map((text) => ({ type: "paragraph", text })),
  }));
  for (let index = 0; index < articles.length; index++) {
    const photo = snapshot.articles[index].team_photo;
    const block = articles[index].blocks.find(block => block.type === 'sports-overview');
    if (block && photo && (/^https:\/\//.test(photo.photo_url || '') || snapshot.demo && /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(photo.photo_url || ''))) block.photo = {src:photo.photo_url,alt:photo.alt || articles[index].title};
  }
  const articleTitle = index => articles[index].title;
  for (let index = 0; index < articles.length; index++) {
    const people = (snapshot.articles[index].people || []).map(person => ({ name: person.name, role: person.role, websiteUrl: personWebsite(person.name, articles[index].teamSlug),
      photo_url: /^https:\/\//.test(person.photo_url || '') || snapshot.demo && (/^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(person.photo_url || '') || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(person.photo_url || '')) ? person.photo_url : null }));
    const galleries = [];
    for (const group of snapshot.articles[index].galleries || []) {
      const images = group.images.map(img => ({ id: img.id, alt: img.alt || group.title || articleTitle(index), src: img.photo_url })).filter(img => /^https:\/\//.test(img.src || '') || snapshot.demo && (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img.src || '') || /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(img.src || '')));
      if (images.length) galleries.push({ type: 'editorial-gallery', id: group.id, title: group.title, coverId: group.cover_id, images });
    }
    const galleryRow = groups => ({type:'editorial-gallery-row',wide:true,galleries:groups});
    if (galleries.length > 3) {
      const blocks = articles[index].blocks;
      // Keep the opening galleries inside the contribution, with the rest at
      // its end. A single long paragraph is split at a sentence/word boundary.
      if (blocks.length === 1 && blocks[0].type === 'paragraph' && !blocks[0].list) {
        const text = blocks[0].text, middle = Math.floor(text.length / 2);
        const boundary = text.indexOf(' ', middle);
        if (boundary > 0) blocks.splice(0,1,{...blocks[0],text:text.slice(0,boundary)},{...blocks[0],offset:boundary,text:text.slice(boundary)});
      }
      blocks.splice(Math.max(1,Math.ceil(blocks.length / 2)),0,galleryRow(galleries.slice(0,3)));
      blocks.push(galleryRow(galleries.slice(3)));
    } else if (galleries.length) articles[index].blocks.push(galleryRow(galleries));
    if (people.length) articles[index].blocks.unshift({ type: 'person-portraits', wide: true, people });
  }
  const youth = articles.filter(article => article.compactSports && article.hasContent);
  const filteredArticles = layout.hidden.some(key => key.startsWith('article:'));
  const activeGroups = ['Herren', 'Frauen'].map(group => {
    const pair = ['I', 'II'].map(number => {
      const match = snapshot.coverMatches?.find(match => match.team === `${group} ${number}`);
      return articles.find(article => article.id === match?.articleId);
    });
    if (!pair.some(article => article?.hasContent)) return null;
    const first = pair.find(Boolean);
    const squad = filteredArticles && pair.filter(Boolean).length === 1 ? `${pair[0] ? 1 : 2}. Mannschaft` : '1. und 2. Mannschaft';
    return { id: first.id, articleIds: pair.filter(Boolean).map(article => article.id), category: 'Aktive · Tabellen & Ergebnisse', title: `${group} · ${squad}`, lead: '', fullPage: true,
      approved: pair.filter(Boolean).every(article => article.approved),
      blocks: [{type:'senior-sports-grid',wide:true,teams:pair.flatMap((article,index)=>!article && filteredArticles ? [] : [{title:`${index+1}. Mannschaft`,websiteUrl:teamWebsite(`${group.toLowerCase()}-${index+1}`),photo:article?.blocks.find(block=>block.type==='sports-overview')?.photo,text:article?.blocks.find(block=>block.type==='sports-overview')?.text || 'Noch keine Sportdaten abgerufen.',compact:false}])}] };
  }).filter(Boolean);
  const coachGroups = ['herren', 'frauen'].map(group => {
    const pair = [1, 2].map(number => articles.find(article => article.kind === 'coach' && article.teamSlug === `${group}-${number}` && article.hasContent));
    if (!pair.some(Boolean)) return null;
    return { id: pair.find(Boolean).id, articleIds: pair.filter(Boolean).map(article => article.id), keepTogether: true,
      category: 'Aktive · Trainerteam', title: `Grußworte · ${group === 'herren' ? 'Herren' : 'Frauen'}`, lead: '',
      approved: pair.filter(Boolean).every(article => article.approved),
      blocks: [{type:'coach-grid',wide:true,teams:pair.flatMap((article,index)=>article ? [{title:`${index+1}. Mannschaft`,websiteUrl:article.websiteUrl,subtitle:article.subtitle,author:article.author || '',blocks:article.blocks}] : [])}] };
  }).filter(Boolean);
  const groupedIds = new Set([...activeGroups, ...coachGroups].flatMap(group => group.articleIds));
  let editorialPages = [];
  const teamPhotoPage = (group, photo, approved) => ({id:`team-photo-${group.toLowerCase()}`,title:`${group} · 1. Mannschaft`,category:'Mannschaftsbild',lead:'',fullPage:true,teamPhotoPage:true,keepWithNext:true,approved,blocks:[{type:'team-photo-spread',wide:true,photo}]});
  const calendar = snapshot.stadium_calendar;
  const appointments = (calendar?.events || []).filter(event => !event.articleId || !hidden.has(stadiumArticleKey({id:event.articleId})));
  const calendarPage = !stadiumBlockHidden(snapshot,'calendar') && appointments.length ? {
    id:'termine',title:'Termine im Blick',category:'Vereinskalender',lead:'',approved:true,keepTogether:true,
    blocks:[{type:'stadium-calendar',wide:true,...calendar,events:appointments}],
  } : null;
  const remaining = articles.filter(article => article.hasContent && !article.compactSports && !groupedIds.has(article.id));
  editorialPages.push(...remaining.filter(article => article.kind === 'board'));
  if (calendarPage) editorialPages.push(calendarPage);
  for (let index = 0; index < 2; index++) {
    const group = index === 0 ? 'Herren' : 'Frauen';
    const sports = activeGroups.find(page => page.title.startsWith(group));
    const photo = sports?.blocks[0].teams.find(team => team.title === '1. Mannschaft')?.photo;
    if (photo) editorialPages.push(teamPhotoPage(group,photo,sports.approved));
    editorialPages.push(...coachGroups.filter(page => page.title.endsWith(group)), ...activeGroups.filter(page => page.title.startsWith(group)));
  }
  editorialPages.push(...remaining.filter(article => !['board', 'free', 'event', 'youth'].includes(article.kind) && !/^(?:u(?:1[2-9])|[a-d][-123])/.test(article.teamSlug || '')));
  editorialPages.push(...remaining.filter(article => ['free', 'event'].includes(article.kind)).map(article => ({...article, sectionKey:'free'})));
  editorialPages.push(...remaining.filter(article => article.kind === 'youth' || article.kind === 'coach' && /^(?:u(?:1[2-9])|[a-d][-123])/.test(article.teamSlug || '')).map(article => ({...article, sectionKey:'youth'})));
  for (let index = 0; index < youth.length; index += 2) {
    const pair = youth.slice(index, index + 2);
    const shortTitle = article => article.title.replace(/^Sport(?: kompakt)?\s*·\s*/i, '').replace(/^BSV Nordstern Radolfzell\s*·\s*/i, '');
    editorialPages.push({ id: pair[0].id, articleIds: pair.map(article => article.id), category: 'Jugend · Tabellen & Ergebnisse',
      title: pair.map(shortTitle).join(' / '), lead: '', automaticSports: pair.every(article => article.automaticSports), approved: pair.every(article => article.approved),
      blocks: [{ type: 'youth-sports-grid', wide: true, teams: pair.map(article => ({ title: shortTitle(article), websiteUrl:article.websiteUrl, ...article.blocks[0] })) }] });
  }
  if (customLayout) {
    const byId = new Map(articles.map(article => [article.id,article]));
    editorialPages = stadiumLayoutEntries(snapshot).flatMap(entry => {
      if (entry.hidden) return [];
      if (entry.type === 'calendar') return calendarPage ? [calendarPage] : [];
      if (entry.type !== 'article') return [{id:entry.key,layoutBlock:entry.type,blocks:[]}];
      const article = byId.get(entry.articleId);
      if (!article?.hasContent) return [];
      const photo = article.blocks.find(block => block.type === 'sports-overview')?.photo;
      const team = /^(herren|frauen)-1$/.exec(article.teamSlug || '')?.[1];
      return photo && team ? [teamPhotoPage(team === 'herren' ? 'Herren' : 'Frauen',photo,article.approved),article] : [article];
    });
  }
  const events = snapshot.articles.filter(
    (article) => article.kind === "event",
  );
  const magazineAds = (stadiumBlockHidden(snapshot,'sponsors') ? [] : snapshot.advertising?.ads || []).map(ad => {
    const asset = String(ad.asset || '');
    if (!/^https:\/\//.test(asset) && !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(asset) && !(snapshot.demo && /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(asset))) {
      throw new Error(`Anzeigenmotiv fehlt: ${ad.name}`);
    }
    return { id: ad.id, name: ad.name, format: ad.format, websiteUrl: ad.websiteUrl, asset,
      width: Number(ad.width) || 1, height: Number(ad.height) || 1 };
  });
  const coverSettings = snapshot.cover_settings ? {...snapshot.cover_settings,articles:(snapshot.cover_settings.articles || []).filter(item => !hidden.has(stadiumArticleKey(item)))} : null;
  const selectedTeasers = coverSettings?.articles || (events.length ? events : articles.filter(article => article.hasContent).slice(0, 3)).map(article => ({id:article.id,alias:''}));
  const matchSlug = match => articles.find(article => article.id === match.articleId)?.teamSlug || match.team.toLowerCase().replace(/ ii$/, '-2').replace(/ i$/, '-1').replace(/ (\d+)$/, '-$1');
  const edition = {
    id: `redaktion/${snapshot.id}`,
    number: coverSettings?.number ?? snapshot.publishes_on.slice(5).split("-").reverse().join("."),
    coverSettings,
    season: `${seasonStart}/${String(seasonStart + 1).slice(-2)}`,
    current: true,
    editorialPreview: preview,
    date: new Date(`${snapshot.publishes_on}T12:00:00Z`).toLocaleDateString(
      "de-DE",
    ),
    focus: snapshot.title,
    headline: coverSettings ? [coverSettings.headline, ""] : [snapshot.title, "Unser Vereinsleben."],
    subtitle: "Geschichten, Mannschaften und Termine aus unserem Verein.",
    photo: validImage ? image : null,
    photoAlt: snapshot.cover_alt || snapshot.title,
    photoCaption: snapshot.cover_credit || "Titelbild der Ausgabe",
    coverMatches: (snapshot.coverMatches || []).filter(match => !hidden.has(stadiumArticleKey({id:match.articleId})) && (!coverSettings?.teamSlugs || coverSettings.teamSlugs.includes(matchSlug(match)))).map(match => ({...match,websiteUrl:teamWebsite(matchSlug(match))})),
    editorialCover: true,
    teaserIds: selectedTeasers.map(item => item.id),
    teaserAliases: Object.fromEntries(selectedTeasers.map(item => [item.id,item.alias])),
    articles,
    editorialPages,
    customLayout,
    magazineAds,
    contacts:stadiumBlockHidden(snapshot,'contacts') ? null : contacts,
    note: snapshot.demo
      ? "Lokale Heftvorschau · keine öffentliche Veröffentlichung."
      : preview
        ? "Private Redaktionsvorschau · Änderungen sind noch nicht veröffentlicht."
        : `Veröffentlicht am ${new Date(snapshot.published_at || Date.now()).toLocaleDateString("de-DE")}.`,
  };
  // All editorial strings enter through JSON or escaped text; no author-supplied HTML is executable.
  const advertisingNote = stadiumBlockHidden(snapshot,'sponsors') ? '' : snapshot.advertising
    ? `${magazineAds.length} Anzeigen · ${snapshot.advertising.demo ? 'lokaler Beispielstand für das Heft vom ' + snapshot.advertising.issueDate : 'Anzeigenstand vom ' + new Date(snapshot.advertising.fetchedAt).toLocaleDateString('de-DE')}.`
    : 'Anzeigen wurden für diese Fassung noch nicht übernommen.';
  if (advertisingNote) edition.note += ' ' + advertisingNote;
  const emptyArticles = articles.filter(article => !article.hasContent).length;
  if (preview && emptyArticles) edition.note += ` ${emptyArticles} Beiträge sind noch ohne Inhalt und erhalten keine eigene Heftseite.`;
  let brandStyle='';
  let neutral=false;
  if(snapshot.brand?.color_scheme){
    const c=suiteBrandColors(snapshot.brand.color_scheme);
    neutral=suiteBrandPalette(c)?.key==='bsv_white';
    brandStyle=`:root{--green:${c.panel};--yellow:${c.accent};--paper:${c.surface};--ink:${c.ink};--muted:${c.panel};--rule:${c.muted}}.photo-shade{background:linear-gradient(0deg,${c.panel} 1%,${c.panel}bc 25%,${c.panel}00 65%)}.cover-stories span{color:${c.accent}}`;
    if(neutral)brandStyle+=`#cover{background:${c.background};color:${c.ink}}.cover-topline,.cover-meta{border-color:${c.muted}}.masthead,.cover-stories{background:${c.primary}}.cover-bottom{color:${c.panel}}.cover-headline,.cover-headline em{color:${c.surface}}.cover-edition{color:${suiteBrandTextOn(c.accent,c.ink)}}.cover-stories a{border-color:${c.muted}}.cover-fixture{border-color:${c.muted}}.graphic-cover .cover-photo-wrap::before{color:${c.muted}}.cover-matches{background:${c.accent};color:${suiteBrandTextOn(c.accent,c.ink)}}.scoreboard>div>span{color:${c.surface}}.goal-score{color:${suiteBrandTextOn(c.accent,c.ink)}}.cover-stories span{color:${c.accent}}`;
    const ribbon=suiteBrandRibbon(c);
    if(ribbon.length)brandStyle+=`#cover{border-top:8px solid transparent;border-image:linear-gradient(90deg,${ribbon.map((color,i)=>`${color} ${i*100/6}% ${(i+1)*100/6}%`).join(',')}) 1}`;
  }
  const christmas = snapshot.brand?.theme_key === 'christmas';
  const coverClass = neutral ? 'light-cover' : 'christmas-cover';
  if (neutral || christmas) {
    const art = `data:image/svg+xml,${encodeURIComponent(neutral ? BSV_LIGHT_HEADER_SVG : BSV_CHRISTMAS_HEADER_SVG)}`;
    const {background,ink,accent} = neutral ? BSV_LIGHT_HEADER : BSV_CHRISTMAS_HEADER;
    brandStyle += `#cover.${coverClass} .masthead{background:${background} url("${art}") right center/100% 100% no-repeat;color:${ink}}#cover.${coverClass} .masthead strong{color:${accent}}`;
  }
  const boot = `const editions=[${safeJson(edition)}];const editionSponsorships={};\n${stadiumReaderAssets.advertisingScript}\n${stadiumReaderAssets.script}`;
  const template = neutral || christmas ? stadiumReaderAssets.template.replace('class="cover paper"',`class="cover paper ${coverClass}"`) : stadiumReaderAssets.template;
  return template
    .replace(
      "%%READER_STYLE%%",
      () =>
        stadiumReaderAssets.css + brandStyle +
        `\n.prose-columns p{white-space:pre-line}`,
    )
    .replace(
      "</body>",
      () =>
        `<script>${boot.replaceAll("</script", "<\\/script")}</script></body>`,
    );
}
