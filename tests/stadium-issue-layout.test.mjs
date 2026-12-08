import test from 'node:test';
import assert from 'node:assert/strict';
import {stadiumLayoutEntries, saveStadiumLayoutSettings} from '../src/stadium-layout.mjs';
import {prepareStadiumCalendar} from '../src/stadium-calendar.mjs';
import {editorialPublicSnapshot, editorialReleaseState} from '../src/editorial-publication.mjs';
import {renderEditorialMagazine} from '../src/stadium-reader.mjs';
import {newsletterSource} from '../src/newsletter.mjs';
import {paginateStadiumEdition} from '../src/stadium-magazine/editorial-layout.mjs';

const articles = [
  {id:'welcome',title:'Grußwort',kind:'board',status:'ready',body:'Willkommen zum Heimspiel.'},
  {id:'private',title:'Unfertige Mannschaftsnotiz',kind:'free',status:'draft',body:'Dieser Entwurf gehört nicht ins Heft.'},
  {id:'notes',title:'Vereinsleben',kind:'free',status:'ready',body:'Gemeinsam für den Verein.'},
];
const issue = {id:'edition',title:'Heimspiel',kind:'stadium',publishes_on:'2026-12-08',cover_path:'test-cover',version:7,previewed_version:7};
const dates = {sourceUrl:'https://suite.bsvnordstern.de/termine',events:[
  {title:'Bodensee Cup – Bambini',date:'2026-12-19',category:'sport',location:'Radolfzell'},
  {title:'Bodensee Cup – F-Jugend',date:'2026-12-20',category:'sport',location:'Radolfzell'},
  {title:'Sommercamp',date:'2027-07-01',category:'sport'},
]};

test('every planned element participates in ordering and visibility, with stale selections removed on save', () => {
  const layout = {order:['block:contacts','article:notes','article:private'],hidden:['article:private','block:sponsors'],eventForecastWeeks:6,eventLimit:2};
  const saved = saveStadiumLayoutSettings(issue,layout,articles);
  const entries = stadiumLayoutEntries({...issue,stadium_layout:saved},articles);
  assert.deepEqual(entries.slice(0,3).map(entry => entry.key),layout.order);
  assert.deepEqual(entries.filter(entry => entry.hidden).map(entry => entry.key),layout.hidden);
  assert.equal(entries.length,6);
  assert.throws(() => saveStadiumLayoutSettings(issue,{...layout,hidden:['article:foreign']},articles),/nicht mehr verfügbar/);
  assert.throws(() => saveStadiumLayoutSettings(issue,{...layout,eventForecastWeeks:13},articles),/1 und 12/);
  assert.deepEqual(saveStadiumLayoutSettings({...issue,stadium_layout:saved},saved,articles.filter(item => item.id !== 'private')).hidden,['block:sponsors']);
});

test('the calendar combines adjacent sport dates and can be the sole visible content', () => {
  const layout = {order:[],hidden:articles.map(article => `article:${article.id}`),eventForecastWeeks:4,eventLimit:4};
  const calendar = prepareStadiumCalendar({...issue,stadium_layout:layout},dates,[]);
  assert.equal(calendar.events.length,1);
  assert.equal(calendar.events[0].title,'Bodensee Cup');
  assert.equal(calendar.events[0].end_date,'2026-12-20');
  assert.equal(editorialReleaseState({...issue,stadium_layout:layout,stadium_calendar:calendar},articles).canPublish,true);
  assert.equal(editorialReleaseState({...issue,stadium_layout:{...layout,hidden:[...layout.hidden,'block:calendar']},stadium_calendar:calendar},articles).canPublish,false);
});

test('hidden articles and blocks are absent from frozen data, the reader and newsletter imports', () => {
  const stadium_layout = {order:['article:notes','block:calendar','article:welcome','block:contacts'], hidden:['article:private','block:sponsors','block:contacts']};
  const stadium_calendar = prepareStadiumCalendar({...issue,stadium_layout},dates,[]);
  const settings = {showHeadline:true,headline:'Heimspiel',teamSlugs:null,articles:[{id:'private',alias:'Intern'},{id:'welcome',alias:''}]};
  const configured = {...issue,stadium_layout,stadium_calendar,cover_settings:settings,advertising:{ads:[{id:'ad',name:'Versteckte Anzeige'}]}};
  assert.equal(editorialReleaseState(configured,articles).canPublish,true);
  const snapshot = editorialPublicSnapshot(configured,articles);
  assert.deepEqual(snapshot.articles.map(article=>article.id),['welcome','notes']);
  assert.deepEqual(snapshot.cover_settings.articles,[{id:'welcome',alias:''}]);
  assert.equal(snapshot.advertising,null);
  const html = renderEditorialMagazine({...snapshot,contacts:{groups:[{title:'Verstecktes Verzeichnis'}],teams:{}}},false);
  const edition = JSON.parse(html.match(/const editions=(\[.*\]);const editionSponsorships=/)[1])[0];
  assert.deepEqual(edition.editorialPages.map(page => page.id),['notes','termine','welcome']);
  assert.deepEqual(edition.teaserIds,['welcome']);
  assert.equal(edition.contacts,null);
  assert.doesNotMatch(html,/Unfertige Mannschaftsnotiz|Dieser Entwurf gehört nicht ins Heft|Versteckte Anzeige|Verstecktes Verzeichnis/);
  const source = newsletterSource({issue_id:issue.id,issue_version:7,published_at:'2026-12-08',snapshot});
  assert.deepEqual(source.articles.map(article=>article.id),['notes','welcome']);
});

test('the manual layout can place the contact section between articles with continuous folios', () => {
  const article = id => ({id,title:id,fullPage:true,blocks:[{type:'paragraph',text:id}]});
  const contacts = {groups:[{id:'board',title:'Vorstand'}]};
  const pages = paginateStadiumEdition({customLayout:true,editorialPages:[article('notes'),{id:'ads',layoutBlock:'sponsors'}, {id:'directory',layoutBlock:'contacts'},article('welcome')],magazineAds:[],contacts},()=>100);
  assert.deepEqual(pages.map(page => [page.id,page.folio]),[['notes',2],['kontakte',3],['welcome',4]]);
});
