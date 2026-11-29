import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from 'cheerio';
import {parseNewsletterStadiumCover,parseNewsletterStadiumArchive,selectNewsletterStadiumCover,loadNewsletterStadiumCover,NEWSLETTER_STADIUM_ARCHIVE} from '../src/newsletter-stadium-cover.mjs';
const card=(issue,date)=>`<article class="issue"><a class="cover"><img src="/images/stadionheft/${issue}.jpg" alt="Cover ${issue}"></a><span class="season">Saison 2026/27</span><h3>Ausgabe ${issue}</h3><time datetime="${date}"></time><a class="read" href="/media/stadionheft/${issue}">Lesen</a></article>`;
const page=cards=>`<main><section class="archive">${cards}</section></main>`;
test('archive import selects the newest complete cover even when entries are unsorted',()=>{
 const cover=parseNewsletterStadiumCover(page(card('3','2026-10-24')+card('1','2026-09-26')+card('5','2026-11-28')),load);
 assert.equal(cover.photo_url,'https://bsvnordstern.de/images/stadionheft/5.jpg');
 assert.equal(cover.url,'https://bsvnordstern.de/media/stadionheft/5');
 assert.equal(cover.title,'Ausgabe 5 · Saison 2026/27');
 assert.equal(cover.date,'2026-11-28');
  const optimized=parseNewsletterStadiumCover(page(card('5','2026-11-28').replace('/images/stadionheft/5.jpg','/images/optimized/stadionheft/5.jpg.w1800.webp')),load);
  assert.equal(optimized.photo_url,'https://bsvnordstern.de/images/stadionheft/5.jpg');
});
test('archive import rejects incomplete pages, invalid dates and images outside the public cover directory',()=>{
 for(const html of ['<h1>Error</h1>',page(card('5','2026-02-30')),page(card('5','2026-11-28').replace('/images/stadionheft/5.jpg','https://example.org/private.jpg'))]){
  assert.throws(()=>parseNewsletterStadiumCover(html,load),/Cover konnte nicht/);
 }
});
test('cover fetch uses the public archive without redirects or private storage links',async()=>{
 const cover=await loadNewsletterStadiumCover({load,fetcher:async(url,options)=>{
  assert.equal(url,NEWSLETTER_STADIUM_ARCHIVE);assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);
  return new Response(page(card('5','2026-11-28')));
 }});
 assert.ok(cover.photo_url.endsWith('/5.jpg'));
 await assert.rejects(loadNewsletterStadiumCover({load,fetcher:async()=>new Response('',{status:503})}),/nicht erreichbar/);
});
test('archive offers all published editions and retains an explicitly chosen older edition',async()=>{
 const html=page(card('3','2026-10-24')+card('5','2026-11-28')+card('1','2026-09-26'));
 const covers=parseNewsletterStadiumArchive(html,load);
 assert.deepEqual(covers.map(cover=>cover.slug),['5','3','1']);
 assert.equal(selectNewsletterStadiumCover(covers).slug,'5');
 assert.equal(parseNewsletterStadiumCover(html,load,'3').photo_url,'https://bsvnordstern.de/images/stadionheft/3.jpg');
 const selected=await loadNewsletterStadiumCover({load,stadiumIssue:'3',fetcher:async()=>new Response(html)});
 assert.equal(selected.slug,'3');
 for(const slug of ['missing','https://example.org/cover','../private',true]) assert.throws(()=>selectNewsletterStadiumCover(covers,slug),/gewählte Stadionheft|gültiges Stadionheft/);
});
