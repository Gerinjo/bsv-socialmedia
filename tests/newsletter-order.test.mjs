import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {load} from 'cheerio';
import {newsletterArticles,newsletterArticleCategory,normalizeNewsletterArticleOrder,newsletterDefaults,normalizeNewsletterSettings,renderEditorialNewsletter,renderNewsletterReader} from '../src/newsletter.mjs';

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
