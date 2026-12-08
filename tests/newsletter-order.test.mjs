import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {load} from 'cheerio';
import {newsletterArticles,newsletterArticleCategory,normalizeNewsletterArticleOrder,newsletterDefaults,normalizeNewsletterSettings,renderEditorialNewsletter,renderNewsletterReader,newsletterLayout,normalizeNewsletterLayoutOrder,renderNewsletterHeader} from '../src/newsletter.mjs';
import {newsletterVisibleSnapshot} from '../src/newsletter-visibility.mjs';

const template=await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8');
const issue={kind:'newsletter',title:'Vereinsnachrichten',publishes_on:'2026-11-29',articles:[
  {id:'greeting',kind:'board',title:'Grußwort des Vorstands',body:'Herzlich willkommen.',status:'ready'},
  {id:'own',kind:'free',title:'Eigener Vereinsbericht',body:'Unser Vereinsleben.',status:'ready'},
  {id:'waived',kind:'coach',title:'Nicht aufgenommen',body:'Verzicht',status:'waived'},
],newsletter_selection:{title:'Stadionheft',articles:[
  {id:'first',kind:'free',title:'Erster Heftartikel',excerpt:'Ein kurzer Bericht.'},
  {id:'second',kind:'youth',title:'Zweiter Heftartikel',excerpt:'Aus der Jugend.'},
]}};
const keys=snapshot=>newsletterArticles(snapshot).map(article=>article.layoutKey);

test('default newsletter layout combines own and imported articles without an approval requirement',()=>{
  assert.deepEqual(keys(issue),['own:greeting','own:own','stadium:first','stadium:second']);
  assert.equal(newsletterArticleCategory(issue.articles[0]),'Grußwort');
  assert.equal(newsletterArticleCategory(issue.articles[1]),'Freier Artikel');
  assert.equal(newsletterArticleCategory({kind:'sports'}),'Sportübersicht');
  assert.doesNotThrow(()=>renderEditorialNewsletter(issue,template,{preview:false}));
});

test('one saved sequence controls interleaved articles in email, text alternative and full reader',()=>{
  const articleOrder=['stadium:second','own:own','stadium:first','own:greeting'];
  const snapshot={...issue,newsletter_settings:{articleOrder}};
  const expected=['artikel-second','artikel-own','artikel-first','artikel-greeting'];
  const mail=renderEditorialNewsletter(snapshot,template,{preview:false});
  for(const html of [mail.html,renderNewsletterReader(snapshot,template)]){
    const $=load(html);
    assert.deepEqual($('[data-newsletter-article],[data-newsletter-excerpt]').map((_,node)=>$(node).attr('id')).get(),expected);
  }
  const titles=['Zweiter Heftartikel','Eigener Vereinsbericht','Erster Heftartikel','Grußwort des Vorstands'];
  for(let i=1;i<titles.length;i++)assert.ok(mail.text.indexOf(titles[i-1])<mail.text.indexOf(titles[i]));
  const normalized=normalizeNewsletterSettings(newsletterDefaults(snapshot));
  assert.deepEqual(normalized.articleOrder,articleOrder);
  normalized.articleOrder.reverse();
  assert.deepEqual(snapshot.newsletter_settings.articleOrder,articleOrder,'normalization mutated the stored sequence');
});

test('deletions disappear immediately and new articles append without phantom layout entries',()=>{
  const snapshot={...issue,newsletter_settings:{articleOrder:['stadium:first','own:greeting','stadium:second','own:own']},articles:[issue.articles[0],{id:'new',title:'Neuer Beitrag',kind:'free',status:'ready',body:'Neu'}],newsletter_selection:{...issue.newsletter_selection,articles:[issue.newsletter_selection.articles[0]]}};
  assert.deepEqual(keys(snapshot),['stadium:first','own:greeting','own:new']);
  assert.deepEqual(keys({...snapshot,newsletter_settings:{articleOrder:[]}}),['own:greeting','own:new','stadium:first']);
  assert.deepEqual(keys({...snapshot,newsletter_selection:null}),['own:greeting','own:new']);
  assert.doesNotMatch(renderEditorialNewsletter(snapshot,template).html,/Eigener Vereinsbericht|Zweiter Heftartikel/);
});

test('layout keys distinguish article sources and reject malformed or oversized orders',()=>{
  const snapshot={...issue,articles:[{id:'same',title:'Eigener Text'}],newsletter_selection:{articles:[{id:'same',title:'Hefttext'}]},newsletter_settings:{articleOrder:['stadium:same','own:same']}};
  assert.deepEqual(keys(snapshot),['stadium:same','own:same']);
  for(const value of [undefined,null,'own:one',['own:one','own:one'],['other:one'],['own:<script>'],[3],Array.from({length:201},(_,i)=>`own:${i}`)])assert.throws(()=>normalizeNewsletterArticleOrder(value),/Reihenfolge/);
});

test('articles, announcements and sponsor blocks share one saved order in HTML, text and reader',()=>{
  const partners=Array.from({length:4},(_,i)=>({id:`partner-${i}`,name:`Partner ${i}`,logo:`https://example.org/logo-${i}.png`,website:`https://example.org/partner-${i}`}));
  const snapshot={...issue,id:'edition',advertising:{newsletterSponsors:{general:partners,youth:partners}},newsletter_settings:{layoutOrder:['sponsor:group-1','block:announcements','stadium:second','own:greeting','sponsor:group-0','own:own','stadium:first']}};
  const plan=newsletterLayout(snapshot);
  assert.deepEqual(plan.map(item=>item.layoutKey),snapshot.newsletter_settings.layoutOrder);
  assert.equal(plan[0].category,'Sponsorenblock');
  for(const html of [renderEditorialNewsletter(snapshot,template,{preview:false}).html,renderNewsletterReader(snapshot,template)]){
    const $=load(html);
    assert.deepEqual($('[data-newsletter-layout]').map((_,node)=>$(node).attr('data-newsletter-layout')).get(),snapshot.newsletter_settings.layoutOrder);
    assert.equal($('[data-newsletter-sponsors]').length,2);
    assert.equal($('[data-newsletter-sponsors] a').length,8);
  }
  const text=renderEditorialNewsletter(snapshot,template,{preview:false}).text;
  assert.ok(text.indexOf('DANKE AN UNSERE JUGENDSPONSOREN')<text.indexOf('TERMINE IM BLICK'));
  assert.ok(text.indexOf('TERMINE IM BLICK')<text.indexOf('Zweiter Heftartikel'));
  assert.ok(text.indexOf('Grußwort des Vorstands')<text.indexOf('DANKE AN UNSERE SPONSOREN'));
  for(const value of [['block:header'],['block:footer'],['sponsor:club','sponsor:club'],['sponsor:<script>']])assert.throws(()=>normalizeNewsletterLayoutOrder(value));
});

test('header-only preview matches the mail header without content, footer or publication changes',()=>{
  const snapshot={...issue,version:12,previewed_version:null,newsletter_settings:{headline:'Vorschau <script>nicht ausführen</script>',name:'Mein Header',intro:'Nur die Einleitung.',showNumber:false}};
  const before=structuredClone(snapshot),html=renderNewsletterHeader(snapshot,template),$=load(html);
  const full=load(renderEditorialNewsletter(snapshot,template).html);
  assert.equal($('[data-bsv-email-header]').html(),full('[data-bsv-email-header]').html());
  assert.equal($('[data-bsv-email-header] h1').text(),'Vorschau <script>nicht ausführen</script>');
  assert.equal($('script,[data-newsletter-article],[data-newsletter-announcements]').length,0);
  assert.doesNotMatch(html,/Newsletter abmelden|Grußwort des Vorstands|Unsere Stadionhefte/);
  assert.deepEqual(snapshot,before);
});

test('the compact club sponsor footer can move before an article while contact details stay last',()=>{
  const partners=Array.from({length:4},(_,i)=>({id:`partner-${i}`,name:`Vereinspartner ${i}`,logo:`https://example.org/${i}.png`,website:`https://example.org/${i}`}));
  const snapshot={...issue,articles:[issue.articles[0]],newsletter_selection:null,advertising:{newsletterSponsors:{general:partners}},newsletter_settings:{layoutOrder:['sponsor:club','own:greeting','block:announcements']}};
  const mail=renderEditorialNewsletter(snapshot,template,{preview:false}),$=load(mail.html);
  assert.equal($('[data-newsletter-layout]').first().attr('data-newsletter-layout'),'sponsor:club');
  assert.equal($('[data-bsv-email-sponsors="club"] a').length,5);
  assert.ok(mail.text.indexOf('UNSERE VEREINSSPONSOREN')<mail.text.indexOf('Grußwort des Vorstands'));
  assert.ok(mail.text.lastIndexOf('Newsletter abmelden:')>mail.text.indexOf('TERMINE IM BLICK'));
});

test('hidden newsletter elements stay in the layout and leave the preview, mail and reader',()=>{
  const layoutHidden = ['own:greeting','stadium:second','block:announcements','block:stadium','sponsor:group-0'];
  const draftEvent = {id:'event',kind:'event',title:'Entwurf Sommerfest',body:'Interne Planung',status:'draft',event:{date:'2026-12-01'}};
  const snapshot = {...issue,
    articles:[{...issue.articles[0],status:'draft'},...issue.articles.slice(1),draftEvent],
    newsletter_calendar:{events:[{title:'Termin aus dem Vereinskalender',date:'2026-12-02'}]},
    advertising:{newsletterSponsors:{general:[],youth:[]}},
    newsletter_settings:{layoutHidden,stadiumIssue:'fae127d8-9d6f-4384-be5c-937c824eac47',layoutOrder:['stadium:first','own:own']},
  };
  const editor = newsletterLayout(snapshot,{includeHidden:true});
  assert.deepEqual(new Set(editor.filter(entry=>entry.hidden).map(entry=>entry.layoutKey)),new Set(layoutHidden));
  const original = structuredClone(snapshot);
  const projection = newsletterVisibleSnapshot(snapshot);
  assert.deepEqual(projection.articles.map(article=>article.id),['own','waived']);
  assert.deepEqual(projection.newsletter_selection.articles.map(article=>article.id),['first']);
  assert.equal(projection.newsletter_calendar,null);
  const mail = renderEditorialNewsletter(snapshot,template,{preview:false});
  assert.equal(mail.preheader,'Unser Vereinsleben.');
  for (const html of [mail.html,renderNewsletterReader(snapshot,template),renderEditorialNewsletter(snapshot,template).html]) {
    const $ = load(html);
    assert.deepEqual($('[data-newsletter-layout]').map((_,node)=>$(node).attr('data-newsletter-layout')).get(),['stadium:first','own:own']);
    assert.doesNotMatch(html,/Sommerfest|Grußwort des Vorstands|Zweiter Heftartikel|Unsere Stadionhefte|Termine im Blick/);
  }
  assert.doesNotMatch(mail.text,/Interne Planung|Herzlich willkommen|Zweiter Heftartikel|TERMINE IM BLICK|UNSERE STADIONHEFTE/);
  assert.deepEqual(snapshot,original);

  const sponsorsHidden = {...snapshot,articles:[issue.articles[1],draftEvent],newsletter_selection:null,
    newsletter_settings:{layoutHidden:['sponsor:club']},
    advertising:{newsletterSponsors:{general:[{id:'one',name:'Test-Vereinspartner',website:'https://example.org/partner'}]}},
  };
  const reader = renderNewsletterReader(sponsorsHidden,template);
  assert.match(reader,/Entwurf Sommerfest/);
  assert.doesNotMatch(reader,/Test-Vereinspartner/);
});
