import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {load} from 'cheerio';
import {editorialSportsBody} from '../src/editorial-sports-format.mjs';
import {parseNewsletterSports,newsletterSportsOwnTeam,renderNewsletterSports} from '../src/newsletter-sports.mjs';
import {newsletterSource,newsletterSelection,renderEditorialNewsletter,renderNewsletterReader} from '../src/newsletter.mjs';

const template=await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8');
const standings=Array.from({length:16},(_,index)=>({position:index+1,team:index===7?'SG Nordstern (flex)':index===15?'Letzter Tabellenverein':`Verein ${index+1}`,matches:12,goals:`${30-index}:${10+index}`,points:36-index}));
const body=editorialSportsBody({name:'BSV Nordstern · Herren I'},{fetchedAt:'2026-11-29T12:00:00Z',table:{competition:'Bezirksliga Bodensee',rows:standings},lastMatches:[{date:'2026-11-22',time:'14:30',home:'SG Nordstern',away:'Verein 1',score:'2:1'}],upcoming:[{date:'2026-12-06',time:'14:00',home:'Verein 2',away:'SG Nordstern'}],referenceDate:'2026-11-29',matchSourceLabel:'Veröffentlichte Verbandsdaten'});
const article={id:'sports',kind:'sports',team_slug:'herren-1',title:'Herren I · Tabelle & Spielplan',status:'ready',body,source_snapshot:{private:'INTERNAL'}};
const publication={issue_id:'10000000-0000-4000-8000-000000000001',issue_version:7,published_at:'2026-11-29T12:00:00Z',snapshot:{kind:'stadium',title:'Veröffentlichtes Heft',articles:[article]}};
const issue={id:'20000000-0000-4000-8000-000000000002',version:3,title:'Nordstern Post',kind:'newsletter',publishes_on:'2026-11-29',articles:[],newsletter_settings:{maxWords:20}};

test('sports imports retain the complete frozen overview independently of normal excerpt limits',()=>{
  const source=newsletterSource(publication);
  assert.ok(source.articles[0].excerpt.length<=420);
  assert.equal(source.articles[0].sports_body,body);
  assert.doesNotMatch(JSON.stringify(source),/INTERNAL|source_snapshot/);
  const selection=newsletterSelection(source,['sports']);
  source.articles[0].sports_body='Later mutation';
  const snapshot={...issue,newsletter_selection:selection};
  for(const html of [renderEditorialNewsletter(snapshot,template,{preview:false}).html,renderNewsletterReader(snapshot,template)]){
    const $=load(html);
    assert.equal($('[data-newsletter-standings] tbody tr').length,16);
    assert.equal($('[data-newsletter-fixtures]').length,2);
    assert.equal($('[data-newsletter-standings] [data-own-team]').text(),'8SG Nordstern (flex)1223:1729');
    assert.match($('[data-newsletter-sports]').text(),/Letzter Tabellenverein/);
    assert.match($('[data-newsletter-sports]').text(),/2:1/);
    assert.doesNotMatch($('[data-newsletter-sports]').text(),/\|/);
    assert.equal($('[data-newsletter-standings] th[scope="col"]').length,5);
    assert.equal($('[data-newsletter-read-more]').length,0);
  }
  assert.match(renderEditorialNewsletter(snapshot,template,{preview:false}).text,/Letzter Tabellenverein/);
});

test('existing saved selections use full bodies from their pinned publication for sports tables',()=>{
  const selection={issue_id:publication.issue_id,issue_version:7,title:publication.snapshot.title,articles:[{id:article.id,kind:'sports',title:article.title,excerpt:'A shortened legacy excerpt',body}]};
  const html=renderEditorialNewsletter({...issue,newsletter_selection:selection},template,{preview:false}).html;
  assert.equal(load(html)('[data-newsletter-standings] tbody tr').length,16);
  assert.doesNotMatch(load(html)('[data-newsletter-sports]').text(),/shortened legacy/);
});

test('sports tables escape source strings and preserve explicit unavailable-data notices',()=>{
  const unsafe=body.replace('Verein 1','<img src=x onerror=bad()>');
  const html=renderNewsletterSports(unsafe);
  assert.doesNotMatch(html,/<img|onerror="/);
  assert.match(html,/&lt;img src=x onerror=bad\(\)&gt;/);
  const absent=renderNewsletterSports('Team\n\nTABELLE · Abruf 29.11.2026\nKeine Verbandstabelle verfügbar.\n\nNÄCHSTE SPIELE · ab 2026-11-29\nKeine kommenden Partien.');
  assert.equal(load(absent)('table').length,0);
  assert.match(absent,/Keine Verbandstabelle verfügbar/);
  assert.equal(parseNewsletterSports(body)[0].rows.length,16);
  assert.equal(newsletterSportsOwnTeam(body),'SG Nordstern (flex)');
});
