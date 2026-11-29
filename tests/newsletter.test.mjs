import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderEditorialNewsletter, newsletterDefaults, normalizeNewsletterSettings, newsletterExcerpt, newsletterSource, newsletterSelection, newsletterArticleUrl } from '../src/newsletter.mjs';
const template = await readFile(new URL('../templates/newsletter.html', import.meta.url), 'utf8');
const snapshot = {kind:'newsletter',title:'Nordstern Post · Oktober',publishes_on:'2026-10-01',articles:[{title:'Aus dem Verein',body:'Wir sehen uns beim BSV!\n\nhttps://bsvnordstern.de/verein/termine?a=1&b=2',author:'Vorstandschaft',status:'ready'}]};

test('newsletter exports an email, retains branding and unsubscribe token, and matches plain text', () => {
  const mail = renderEditorialNewsletter(snapshot, template, {preview:false});
  assert.match(mail.html, /data-bsv-email-header/);
  assert.match(mail.html, /email-header-organic.png/);
  assert.match(mail.html, /bsv-nordstern.png/);
  assert.match(mail.html, /Oktober 2026/);
  assert.match(mail.html, /href="https:\/\/bsvnordstern.de\/verein\/termine\?a=1&amp;b=2"/);
  for (const output of [mail.html, mail.text]) {
    assert.ok(output.includes('Wir sehen uns beim BSV!'));
    assert.ok(output.includes('{{{RESEND_UNSUBSCRIBE_URL}}}'));
  }
  assert.doesNotMatch(mail.html, /<script|<iframe|stadium-reader|\{\{CONTENT\}\}/);
  assert.equal(mail.subject, snapshot.title);
});
test('newsletter distinguishes preview from export and rejects wrong issue type', () => {
  const draft = structuredClone(snapshot);
  draft.articles[0].status = 'review';
  assert.match(renderEditorialNewsletter(draft, template).html, /noch nicht freigegeben/);
  assert.throws(() => renderEditorialNewsletter(draft, template, {preview:false}), /freigeben/);
  assert.throws(() => renderEditorialNewsletter({...snapshot,articles:[]}, template, {preview:false}), /freigeben/);
  assert.throws(() => renderEditorialNewsletter({...snapshot,kind:'stadium'}, template), /Newsletter-Ausgabe/);
});
test('announcements follow the greeting with helper links in every format and no substitute pictures', async () => {
  const {load} = await import('cheerio');
  const {renderNewsletterReader} = await import('../src/newsletter.mjs');
  const issue = {...snapshot,articles:[
    {id:'news',title:'Vereinsnachricht',body:'Neuigkeiten.',status:'ready'},
    {id:'greeting',kind:'board',title:'Grußwort',body:'Herzlich willkommen!',status:'ready'},
    {id:'end',title:'Abschluss',body:'Bis bald.',status:'ready'},
  ]};
  for (const mail of [renderEditorialNewsletter(issue,template),renderEditorialNewsletter(issue,template,{preview:false}),{html:renderNewsletterReader(issue,template)}]) {
    const $ = load(mail.html);
    assert.equal($('[data-newsletter-announcements]').length,1);
    assert.equal($('#artikel-greeting').parent().next().find('[data-newsletter-announcements]').length,1);
    assert.equal($('[data-newsletter-announcements] img').length,0);
    assert.equal($('[data-newsletter-helpers] a').attr('href'),'https://linktr.ee/bsvevents');
    if (mail.text) {
      assert.ok(mail.text.indexOf('Herzlich willkommen!') < mail.text.indexOf('TERMINE IM BLICK'));
      assert.ok(mail.text.indexOf('TERMINE IM BLICK') < mail.text.indexOf('Bis bald.'));
      assert.ok(mail.text.includes('https://linktr.ee/bsvevents'));
    }
  }
  for (const articles of [[],snapshot.articles]) {
    assert.match(renderEditorialNewsletter({...snapshot,articles},template).html,/data-newsletter-announcements/);
  }
});
test('announcements sort future selected events and retain pictures, date, time, location and reader links', async () => {
  const {load} = await import('cheerio');
  const event = (id,date,time='') => ({id,title:id,kind:'event',body:'Programm.',status:'ready',event:{date,time,location:'Sportplatz & Halle'}});
  const issue = {...snapshot,id:'issue',version:3,newsletter_settings:{eventForecastWeeks:8},articles:[
    {...snapshot.articles[0],id:'greeting',title:'Hallo Nordstern-Familie!'},
    event('Später','2026-11-01'),event('Vergangen','2026-09-30'),event('Früher','2026-10-01','14:00'),event('Ungültig','2026-02-30'),
  ]};
  issue.articles[3].galleries = [{images:[{photo_url:'https://bsvnordstern.de/images/fest.jpg',alt:'Unser Fest'}]}];
  const mail = renderEditorialNewsletter(issue,template,{preview:false});
  const $ = load(mail.html), block = $('[data-newsletter-announcements]');
  assert.ok(block.text().indexOf('Früher') < block.text().indexOf('Später'));
  assert.doesNotMatch(block.text(),/Vergangen|Ungültig/);
  assert.ok(block.text().includes('01.10.2026'));
  assert.ok(block.text().includes('14:00 Uhr · Sportplatz & Halle'));
  assert.equal(block.find('[data-newsletter-event-background]').length,1);
  assert.equal(block.find('[data-newsletter-event-background]').attr('background'),'https://bsvnordstern.de/images/fest.jpg');
  assert.match(block.find('[data-newsletter-event-background]').attr('style'),/background-image:linear-gradient/);
  assert.equal(block.find('[data-newsletter-event]').last().find('[data-newsletter-event-background]').length,0);
  assert.equal(block.find('.newsletter-event-copy a').first().attr('href'),'https://suite.bsvnordstern.de/newsletter/issue?version=3#artikel-Fr%C3%BCher');
  assert.equal($('#artikel-Früher img').length,0);
  assert.ok(mail.text.includes('01.10.2026 · 14:00 Uhr · Sportplatz & Halle'));
  const preview = load(renderEditorialNewsletter(issue,template,{readerUrl:'blob:local-reader'}).html);
  assert.equal(preview('[data-newsletter-announcements] .newsletter-event-copy a').first().attr('href'),'blob:local-reader#artikel-Fr%C3%BCher');
});
test('homepage calendar events and editorial sports events have separate labelled groups in every format', async () => {
  const {load} = await import('cheerio');
  const {renderNewsletterReader} = await import('../src/newsletter.mjs');
  const issue = {...snapshot,newsletter_calendar:{complete:true,events:[
    {title:'Vereinssitzung',date:'2026-10-05',time:'19:00',location:'Clubheim',description:'Wir planen gemeinsam.',url:'https://bsvnordstern.de/verein/termine/'},
    {title:'Alte Sitzung',date:'2026-09-30'},
  ]},articles:[...snapshot.articles,{id:'sport',kind:'event',title:'Sportfest',body:'Ein Tag voller Sport.',status:'ready',event:{date:'2026-10-06'}}]};
  for (const mail of [renderEditorialNewsletter(issue,template),renderEditorialNewsletter(issue,template,{preview:false}),{html:renderNewsletterReader(issue,template)}]) {
    const $ = load(mail.html), club=$('[data-newsletter-club-events]'), sport=$('[data-newsletter-sport-events]');
    assert.match(club.text(),/Vereinsveranstaltung.*Vereinssitzung/);
    assert.doesNotMatch(club.text(),/Sportfest|Alte Sitzung/);
    assert.match(sport.text(),/Sportevent.*Sportfest/);
    assert.doesNotMatch(sport.text(),/Vereinssitzung/);
    assert.equal(club.find('img, .newsletter-event-image-cell').length,0);
    if(mail.text) assert.match(mail.text,/VEREINSVERANSTALTUNG[\s\S]*Vereinssitzung[\s\S]*SPORTEVENT[\s\S]*Sportfest/);
  }
});
test('selected magazine events preserve their frozen dates for newsletter announcements', () => {
  const article={id:'event',kind:'event',title:'Vereinsfest',body:'Einladung',status:'ready',event:{date:'2026-10-15',time:'15:00',location:'BSV'}};
  const source=newsletterSource({...publication,snapshot:{...publication.snapshot,articles:[article]}});
  const selection=newsletterSelection(source,['event']);
  article.event.date='2020-01-01';
  assert.equal(selection.articles[0].event.date,'2026-10-15');
  const mail=renderEditorialNewsletter({...snapshot,articles:[],newsletter_selection:selection},template,{preview:false});
  assert.match(mail.text,/15\.10\.2026 · 15:00 Uhr · BSV/);
});
test('untrusted editorial text and titles stay text in newsletter HTML', () => {
  const hostile = {...snapshot,title:'<script>alert(1)</script>',articles:[{title:'<img src=x onerror=alert(1)>',body:'<script>alert(1)</script>\n\njavascript:alert(1)',status:'ready'}]};
  const result = renderEditorialNewsletter(hostile, template, {preview:false});
  assert.doesNotMatch(result.html, /<script|<img src=x|href="javascript:/);
  assert.ok(result.text.includes('<script>alert(1)</script>'));
});
test('expiring article images cannot escape into sendable mail exports', () => {
  const withImages = structuredClone(snapshot);
  withImages.articles[0].galleries = [{images:[{photo_url:'https://example.org/storage/v1/object/sign/gallery/photo.png?token=secret',alt:'Vereinsfoto'}]}];
  assert.match(renderEditorialNewsletter(withImages, template).html, /Vereinsfoto/);
  assert.throws(() => renderEditorialNewsletter(withImages, template, {preview:false}), /dauerhaften öffentlichen Link/);
  withImages.articles[0].galleries[0].images[0].photo_url = 'https://bsvnordstern.de/images/foto.png';
  const result = renderEditorialNewsletter(withImages, template, {preview:false});
  assert.match(result.html, /src="https:\/\/bsvnordstern.de\/images\/foto.png"/);
  assert.match(result.text, /https:\/\/bsvnordstern.de\/images\/foto.png/);
});

test('every newsletter has the fixed stadium section in HTML and text, even without published issues', () => {
  for (const mail of [renderEditorialNewsletter(snapshot, template, {preview:false}), renderEditorialNewsletter({...snapshot,articles:[]}, template)]) {
    assert.equal((mail.html.match(/data-newsletter-stadium-magazines/g) || []).length, 1);
    assert.ok(mail.html.includes('Unsere Stadionhefte'));
    assert.ok(mail.text.includes('UNSERE STADIONHEFTE'));
    assert.ok(mail.html.includes('href="https://gerinjo.github.io/bsv-stadionheft-pages/"'));
    assert.ok(mail.text.includes('https://gerinjo.github.io/bsv-stadionheft-pages/'));
  }
});
test('newsletter links published stadium issues newest first, including editions with newer drafts', () => {
  const older = {id:'10000000-0000-0000-0000-000000000001',kind:'stadium',published_at:'2026-09-10T12:00:00Z',published_version:2,version:2,title:'Altes Heft'};
  const newer = {id:'20000000-0000-0000-0000-000000000002',kind:'stadium',published_at:'2026-09-20T12:00:00Z',published_version:3,version:4,title:'Interner neuer Entwurfstitel'};
  const stadiumIssues = [older, newer, older,
    {...older,id:'30000000-0000-0000-0000-000000000003',published_at:null,published_version:null},
    {...older,id:'40000000-0000-0000-0000-000000000004',kind:'newsletter'},
    {...older,id:'50000000-0000-0000-0000-000000000005',published_at:'invalid'},
    {...older,id:'demo-stadium'},
    {...older,id:'60000000-0000-0000-0000-000000000006',published_version:null},
  ];
  const preview = renderEditorialNewsletter(snapshot, template, {stadiumIssues});
  const exported = renderEditorialNewsletter(snapshot, template, {stadiumIssues,preview:false});
  assert.equal(preview.html.replaceAll('https://suite.bsvnordstern.de/newsletter/abmelden?vorschau=1', 'https://suite.bsvnordstern.de/newsletter/abmelden#{{{RESEND_UNSUBSCRIBE_URL}}}'), exported.html);
  for (const content of [exported.html, exported.text]) {
    const prefix = 'https://suite.bsvnordstern.de/stadionheft/';
    assert.ok(content.includes(prefix + older.id));
    assert.ok(content.includes(prefix + newer.id));
    assert.ok(content.indexOf(prefix + newer.id) < content.indexOf(prefix + older.id));
    assert.equal(content.split(prefix + older.id).length - 1, 1);
    assert.ok(content.includes('20.9.2026'));
    assert.ok(!content.includes(newer.title));
    for (const excluded of stadiumIssues.slice(3)) assert.ok(!content.includes(prefix + excluded.id));
  }
});

test('stadium section displays the full latest homepage cover in mail, text and the reader',async()=>{
 const {load}=await import('cheerio');
 const {renderNewsletterReader}=await import('../src/newsletter.mjs');
 const stadiumCover={photo_url:'https://bsvnordstern.de/images/stadionheft/2026-27-ausgabe-5.jpg',url:'https://bsvnordstern.de/media/stadionheft/2026-27-ausgabe-5',title:'Ausgabe 5 · Saison 2026/27',alt:'Titelbild vom 28.11.2026',date:'2026-11-28'};
 const stadiumIssues=[{id:'20000000-0000-4000-8000-000000000002',kind:'stadium',published_at:'2026-09-15T12:00:00Z',published_version:3,version:4,cover_url:'https://example.org/PRIVATE-DRAFT.jpg'}];
 for(const mail of [renderEditorialNewsletter(snapshot,template,{stadiumIssues,stadiumCover}),renderEditorialNewsletter(snapshot,template,{stadiumIssues,stadiumCover,preview:false}),{html:renderNewsletterReader({...snapshot,newsletter_stadium_cover:stadiumCover},template,{stadiumIssues})}]){
  const $=load(mail.html),cover=$('[data-newsletter-stadium-cover]');
  assert.equal(cover.length,1);
  assert.equal(cover.find('img').attr('src'),stadiumCover.photo_url);
  assert.equal(cover.find('img').attr('width'),'220');
  assert.equal(cover.find('a').attr('href'),stadiumCover.url);
  assert.doesNotMatch(mail.html,/PRIVATE-DRAFT/);
  if(mail.text)assert.ok(mail.text.includes(stadiumCover.photo_url));
 }
 for(const invalid of [{...stadiumCover,url:'javascript:alert(1)'},{...stadiumCover,photo_url:'https://example.org/sign/cover.jpg?token=private'}]){
  const mail=renderEditorialNewsletter(snapshot,template,{stadiumCover:invalid,preview:false});
  assert.ok(!load(mail.html)('[data-newsletter-stadium-cover]').length);
 }
});

test('a selected stadium edition controls cover, caption and link and cannot silently become the latest',async()=>{
 const {load}=await import('cheerio');
 const cover={slug:'2026-27-ausgabe-3',photo_url:'https://bsvnordstern.de/images/stadionheft/2026-27-ausgabe-3.jpg',url:'https://bsvnordstern.de/media/stadionheft/2026-27-ausgabe-3',title:'Ausgabe 3 · Saison 2026/27'};
 const issue={...snapshot,newsletter_settings:{stadiumIssue:cover.slug}};
 const mail=renderEditorialNewsletter(issue,template,{stadiumCover:cover,preview:false});
 const $=load(mail.html);
 assert.equal($('[data-newsletter-stadium-cover] img').attr('src'),cover.photo_url);
 assert.equal($('[data-newsletter-stadium-cover] a').attr('href'),cover.url);
 assert.ok(mail.text.includes(cover.url));
 assert.throws(()=>renderEditorialNewsletter(issue,template,{stadiumCover:{...cover,slug:'2026-27-ausgabe-5'}}),/gewählte Stadionheft/);
 assert.throws(()=>renderEditorialNewsletter(issue,template),/gewählte Stadionheft/);
 for(const stadiumIssue of ['https://example.org','../cover',true,'x'.repeat(101)]) assert.throws(()=>normalizeNewsletterSettings({...newsletterDefaults(snapshot),stadiumIssue}));
 assert.equal(normalizeNewsletterSettings(newsletterDefaults(snapshot)).stadiumIssue,'');
});

test('newsletter settings reach HTML, text and email metadata in the wider framed layout', () => {
  const settings = {...newsletterDefaults(snapshot), name:'Sternenpost & Verein',number:'02 / 2026',headline:'Gemeinsam in den Herbst',intro:'Erste Zeile.\nZweite Zeile.',kicker:'UNSER VEREIN',subject:'Deine Oktoberpost',preheader:'Das erwartet dich im Oktober'};
  const mail = renderEditorialNewsletter({...snapshot,newsletter_settings:settings}, template, {preview:false});
  assert.equal(mail.subject, settings.subject);
  assert.equal(mail.preheader, settings.preheader);
  assert.ok(mail.html.includes('Sternenpost &amp; Verein'));
  assert.ok(mail.text.includes(settings.name));
  for (const output of [mail.html,mail.text]) {
    assert.ok(output.includes('Ausgabe 02 / 2026 · Oktober 2026'));
    assert.ok(output.includes(settings.headline));
    assert.ok(output.includes(settings.kicker));
  }
  assert.match(mail.html, /Erste Zeile.<br \/>Zweite Zeile./);
  assert.match(mail.html, /max-width:960px[^"]*box-shadow:0 10px 35px/);
  assert.match(mail.html, /\[if mso\]><table[^>]*width="960"/);
  assert.ok(!mail.html.includes('{{BRAND}}'));
});
test('visibility settings remove header fields from HTML and text while stadium links remain', () => {
  const settings = {...newsletterDefaults(snapshot),name:'HiddenName',number:'HiddenNumber',headline:'HiddenHeadline',kicker:'HiddenKicker',intro:'HiddenIntro',preheader:'Explicit preview',showName:false,showNumber:false,showDate:false,showHeadline:false,showKicker:false,showIntro:false};
  const mail = renderEditorialNewsletter({...snapshot,newsletter_settings:settings}, template, {preview:false});
  for (const output of [mail.html,mail.text]) {
    for (const hidden of ['HiddenName','HiddenNumber','HiddenHeadline','HiddenKicker','HiddenIntro','Oktober 2026']) assert.ok(!output.includes(hidden), hidden);
    assert.ok(output.includes('https://gerinjo.github.io/bsv-stadionheft-pages/'));
  }
});
test('newsletter settings validation rejects malformed fields and does not accept unrelated data', () => {
  const settings = newsletterDefaults(snapshot);
  for (const invalid of [null,[],{...settings,name:''},{...settings,number:'x'.repeat(31)},{...settings,showDate:'false'},{...settings,subject:'Subject\nBcc: test@example.org'},{...settings,intro:{html:'content'}}]) {
    assert.throws(() => normalizeNewsletterSettings(invalid));
  }
  const normalized = normalizeNewsletterSettings({...settings,name:'  Meine Post  ',stadiumLinks:[],html:'<script>'});
  assert.equal(normalized.name,'Meine Post');
  assert.ok(!('stadiumLinks' in normalized));
  assert.ok(!('html' in normalized));
  assert.equal(newsletterDefaults(snapshot).name,'NORDSTERN POST');
});

const publication = {issue_id:'10000000-0000-4000-8000-000000000001',issue_version:8,published_at:'2026-09-24T10:00:00Z',snapshot:{kind:'stadium',title:'Unser Stadionheft',articles:[
  {id:'one',title:'Erster Artikel',author:'Vorstand',status:'ready',body:'Gemeinsam gestalten wir den Verein. '.repeat(25)+'Nur im vollständigen Heft.'},
  {id:'two',title:'Zweiter Artikel',status:'ready',body:'Kurze Nachricht.'},
  {id:'draft',title:'Geheim',status:'draft',body:'Unveröffentlichter Entwurf'},
  {id:'empty',title:'Leer',status:'ready',body:'  '},
]}};
test('published magazine selection contains only available articles, in magazine order, as frozen excerpts',()=>{
  const source = newsletterSource(publication);
  assert.deepEqual(source.articles.map(a=>a.id),['one','two']);
  const selection = newsletterSelection(source,['two','one']);
  assert.deepEqual(selection.articles.map(a=>a.id),['one','two']);
  assert.ok(selection.articles[0].excerpt.length<=420);
  assert.ok(selection.articles[0].excerpt.endsWith('…'));
  assert.ok(!selection.articles[0].excerpt.includes('Nur im vollständigen Heft.'));
  source.articles[0].excerpt = 'Geändert';
  assert.notEqual(selection.articles[0].excerpt,source.articles[0].excerpt);
  assert.equal(newsletterSelection(source,[]),null);
  for(const invalid of [null,['draft'],['one','one'],[42],Array(31).fill('one')]) assert.throws(()=>newsletterSelection(source,invalid));
  for(const invalid of [null,{...publication,published_at:null},{...publication,issue_version:0},{...publication,snapshot:{kind:'newsletter'}}]) assert.throws(()=>newsletterSource(invalid));
});
test('teasers normalize whitespace and shorten at a sentence or word boundary within 420 characters',()=>{
  assert.equal(newsletterExcerpt('Hallo\n\nVerein!   Weiter.'),'Hallo Verein! Weiter.');
  assert.equal(newsletterExcerpt('x'.repeat(420)),'x'.repeat(420));
  assert.equal(newsletterExcerpt('x'.repeat(421)),'x'.repeat(419)+'…');
  const sentence='Wort '.repeat(45).trim()+'.';
  assert.equal(newsletterExcerpt(sentence+' Noch mehr Worte'.repeat(30)),sentence+'…');
  const result=newsletterExcerpt('Vereinsleben '.repeat(100));
  assert.ok(result.endsWith('Vereinsleben…'));
  assert.ok(result.length<=420);
});
test('a newsletter can export selected magazine teasers alone with pinned article links in HTML and text',()=>{
  const selection=newsletterSelection(newsletterSource(publication),['one']);
  const mail=renderEditorialNewsletter({...snapshot,articles:[],newsletter_selection:selection},template,{preview:false});
  const url=newsletterArticleUrl(selection,selection.articles[0]);
  assert.ok(url.endsWith('/stadionheft/'+publication.issue_id+'?version=8#artikel/one'));
  for(const output of [mail.html,mail.text]){
    assert.ok(output.includes('Erster Artikel'));
    assert.ok(output.includes(selection.articles[0].excerpt));
    assert.ok(output.includes(url));
    assert.ok(!output.includes('Zweiter Artikel'));
    assert.ok(!output.includes('Nur im vollständigen Heft.'));
  }
  assert.equal(mail.preheader,selection.articles[0].excerpt.slice(0,160));
  assert.match(mail.html,/data-newsletter-stadium-magazines/);
  assert.throws(()=>renderEditorialNewsletter({...snapshot,articles:[{title:'Offen',body:'Text',status:'draft'}],newsletter_selection:selection},template,{preview:false}),/freigeben/);
  selection.title='<script>bad()</script>';
  selection.articles[0].excerpt='<img src=x onerror=bad()>';
  assert.doesNotMatch(renderEditorialNewsletter({...snapshot,newsletter_selection:selection},template).html,/<script>|<img src=x/);
});

test('sendable newsletter links to the confirmation page with the personal Resend token; preview is harmless',()=>{
  const sent=renderEditorialNewsletter(snapshot,template,{preview:false});
  for(const output of [sent.html,sent.text])assert.ok(output.includes('/newsletter/abmelden#{{{RESEND_UNSUBSCRIBE_URL}}}'));
  assert.doesNotMatch(sent.html,/href="\{\{\{RESEND_UNSUBSCRIBE_URL/);
  const preview=renderEditorialNewsletter(snapshot,template);
  assert.match(preview.html,/newsletter\/abmelden\?vorschau=1/);
  assert.doesNotMatch(preview.html,/RESEND_UNSUBSCRIBE_URL|\{\{UNSUBSCRIBE_URL/);
});

test('central team photos survive a newsletter export and frozen magazine import',()=>{
 const url='https://example.org/storage/v1/object/public/team-photos/team/hash.jpg';
 const image={photo_url:url,alt:'Erste Mannschaft & Freunde'};
 const article={id:'team',title:'Unsere Mannschaft',status:'ready',body:'Gemeinsam in die Saison.',galleries:[{images:[image]}]};
 const direct=renderEditorialNewsletter({...snapshot,articles:[article]},template,{preview:false});
 assert.ok(direct.html.includes(url));assert.ok(direct.text.includes(url));assert.ok(direct.html.includes('Erste Mannschaft &amp; Freunde'));
 const source=newsletterSource({...publication,snapshot:{...publication.snapshot,articles:[article]}});
 const selection=newsletterSelection(source,['team']);
 source.articles[0].images[0].photo_url='https://example.org/new.jpg';
 assert.equal(selection.articles[0].images[0].photo_url,url);
 const imported=renderEditorialNewsletter({...snapshot,articles:[],newsletter_selection:selection},template,{preview:false});
 assert.ok(imported.html.includes(url));assert.ok(imported.text.includes(url));
 const signed={photo_url:'https://example.org/storage/v1/object/sign/private.jpg?token=secret'};
 const privateSource=newsletterSource({...publication,snapshot:{...publication.snapshot,articles:[{...article,galleries:[{images:[signed]}]}]}});
 assert.deepEqual(privateSource.articles[0].images,[]);
});

test('all selected personnel portraits reach direct newsletter mail and frozen magazine excerpts',()=>{
 const url='https://example.org/storage/v1/object/public/editorial-public-images/issue/frozen.jpg';
 const person={name:'Anna & Beispiel',role:'Jugendleiterin',photo_url:url};
 const article={id:'greeting',title:'Aus dem Vorstand',status:'ready',body:'Willkommen im Verein.',people:[person]};
 const direct=renderEditorialNewsletter({...snapshot,articles:[article]},template,{preview:false});
 assert.ok(direct.html.includes(url));assert.ok(direct.html.includes('Anna &amp; Beispiel'));assert.ok(direct.html.includes('Jugendleiterin'));assert.ok(direct.text.includes(url));
 const source=newsletterSource({...publication,snapshot:{...publication.snapshot,articles:[article]}});
 const selection=newsletterSelection(source,['greeting']);
 source.articles[0].people[0].photo_url='https://example.org/changed.jpg';
 const imported=renderEditorialNewsletter({...snapshot,articles:[],newsletter_selection:selection},template,{preview:false});
 assert.ok(imported.html.includes(url));assert.ok(imported.text.includes(url));
 const signed={...person,photo_url:'https://example.org/storage/v1/object/sign/private.jpg?token=temporary'};
 assert.throws(()=>renderEditorialNewsletter({...snapshot,articles:[{...article,people:[signed]}]},template,{preview:false}),/dauerhaften öffentlichen Link/);
 const local={...person,photo_url:'data:image/png;base64,aGVsbG8='};
 assert.ok(renderEditorialNewsletter({...snapshot,demo:true,articles:[{...article,people:[local]}]},template).html.includes(local.photo_url));
 assert.throws(()=>renderEditorialNewsletter({...snapshot,demo:true,articles:[{...article,people:[local]}]},template,{preview:false}),/dauerhaften öffentlichen Link/);
});

test('word-limited articles always end in a button to the pinned complete newsletter; reading keeps the full body', async () => {
 const {newsletterWordExcerpt,renderNewsletterReader,newsletterReaderUrl}=await import('../src/newsletter.mjs');
 const body=Array.from({length:150},(_,i)=>`Wort${i+1}`).join(' ')+'\n\nDer vollständige Abschluss.';
 const issue={...snapshot,id:'10000000-0000-4000-8000-000000000001',version:12,newsletter_settings:{...newsletterDefaults(snapshot),maxWords:20,preheader:'Neuigkeiten'},articles:[{id:'article-1',title:'Langer Beitrag',status:'ready',body}]};
 assert.equal(newsletterWordExcerpt(body,20).split(/\s+/).length,20);
 assert.ok(newsletterWordExcerpt(body,20).endsWith('Wort20…'));
 assert.equal(newsletterWordExcerpt('Kurz.\n\nZwei Absätze.',20),'Kurz.\n\nZwei Absätze.');
 const mail=renderEditorialNewsletter(issue,template,{preview:false});
 for(const output of [mail.html,mail.text]) {assert.ok(output.includes('Wort20…'));assert.ok(!output.includes('Wort21'));assert.ok(output.includes(newsletterReaderUrl(issue,'article-1')));}
 assert.match(mail.html,/target="_blank"/);
 const reader=renderNewsletterReader(issue,template);
 assert.ok(reader.includes('Wort150'));assert.ok(reader.includes('Der vollständige Abschluss.'));
 assert.match(reader,/id="artikel-article-1"/);
 assert.doesNotMatch(reader,/<script|<button|<iframe|Weiterlesen →|RESEND_UNSUBSCRIBE_URL/);
 for(const maxWords of [0,19,501,'120',NaN,1.5]) assert.throws(()=>normalizeNewsletterSettings({...newsletterDefaults(snapshot),maxWords}));
 const portrait=renderEditorialNewsletter({...issue,articles:[{...issue.articles[0],people:[{name:'Anna',role:'Jugendleiterin',photo_url:'https://example.org/anna.jpg'}]}]},template);
 assert.match(portrait.html,/class="newsletter-portrait" style="float:left/);
});

test('sponsor blocks count direct and imported articles together and draw four unique youth partners stably', async () => {
 const {newsletterSponsorSelection}=await import('../src/newsletter.mjs');
 const pool=Array.from({length:9},(_,i)=>({id:`s${i}`,name:`Jugendpartner ${i}`,logo:`https://example.org/${i}.png`,website:`https://example.org/${i}`}));
 const general=pool.map(p=>({...p,id:'general-'+p.id,name:'Allgemein '+p.name}));
 const issue={...snapshot,id:'issue-a',version:1,advertising:{newsletterSponsors:{general,youth:pool}},articles:[
  {id:'one',title:'Allgemein',kind:'free',body:'Verein',status:'ready'},
  {id:'two',title:'Jugend',kind:'free',department_group:'youth_department',body:'Junge Sterne',status:'ready'},
  {id:'three',title:'Weiter',body:'Verein',status:'ready'},
 ],newsletter_selection:{title:'Heft',articles:[{id:'four',title:'Heftartikel',excerpt:'Aus dem Heft'}]}};
 const mail=renderEditorialNewsletter(issue,template,{preview:false});
 assert.equal((mail.html.match(/data-newsletter-sponsors=/g)||[]).length,2);
 assert.ok(mail.html.indexOf('Junge Sterne')<mail.html.indexOf('data-newsletter-sponsors="youth"'));
 assert.ok(mail.html.indexOf('data-newsletter-sponsors="youth"')<mail.html.indexOf('>Weiter</h2>'));
 assert.ok(mail.html.indexOf('Heftartikel')<mail.html.indexOf('data-newsletter-sponsors="general"'));
 const youthBlock=mail.html.split('data-newsletter-sponsors="youth"')[1].split('data-newsletter-article')[0];
 assert.equal((youthBlock.match(/<img /g)||[]).length,4);
 assert.ok(!youthBlock.includes('Allgemein Jugendpartner'));
 assert.equal(mail.html,renderEditorialNewsletter(issue,template,{preview:false}).html);
 const chosen=newsletterSponsorSelection([...pool,pool[0]],'issue-a:0:youth');
 assert.equal(chosen.length,4);assert.equal(new Set(chosen.map(p=>p.id)).size,4);
 assert.deepEqual(chosen,newsletterSponsorSelection(pool.toReversed(),'issue-a:0:youth'));
 assert.notDeepEqual(chosen,newsletterSponsorSelection(pool,'issue-b:0:youth'));
 const single={...issue,articles:[{...issue.articles[1],kind:'youth'}],newsletter_selection:null};
 assert.equal((renderEditorialNewsletter(single,template).html.match(/data-newsletter-sponsors="youth"/g)||[]).length,1);
 assert.throws(()=>renderEditorialNewsletter({...single,advertising:{newsletterSponsors:{general,youth:pool.slice(0,3)}}},template,{preview:false}),/vier freigegebene Jugendsponsoren/);
});
