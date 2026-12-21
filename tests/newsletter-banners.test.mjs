import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from 'cheerio';
import {readFile} from 'node:fs/promises';
import {NEWSLETTER_BANNER_PRESETS,NEWSLETTER_BANNER_ART,newsletterBannerSettings,newsletterBannerUrl} from '../src/newsletter-banners.mjs';
import {newsletterLayout,newsletterLayoutVisibility,renderEditorialNewsletter,renderNewsletterReader} from '../src/newsletter.mjs';
import {newsletterVisibleSnapshot} from '../src/newsletter-visibility.mjs';
import {newsletterTemplate} from '../src/newsletter-template.mjs';
import {SUITE_BRAND_PALETTES} from '../src/suite-brand.mjs';

const item = (extra={})=>({...NEWSLETTER_BANNER_PRESETS[0],id:crypto.randomUUID(),mode:'color',background:'#f4d638',foreground:'#092f20',...extra});
const block = (...items)=>({id:crypto.randomUUID(),items});
const issue = {kind:'newsletter',title:'Vereinszeitung',publishes_on:'2026-12-20',articles:[
  {id:'lead',title:'Willkommen',body:'Bericht aus dem Verein.',kind:'free',status:'ready'}]};
const settings = (...blocks)=>newsletterBannerSettings(issue,blocks);

test('all three presets point to the club and have a matching versioned illustration',async()=>{
  assert.deepEqual(NEWSLETTER_BANNER_PRESETS.map(p=>p.url),['https://bsvnordstern.de/verein/mitglied-werden/','https://bsvnordstern.de/foerderverein/mitglied-werden/','https://linktr.ee/bsvevents']);
  for(const preset of NEWSLETTER_BANNER_PRESETS) {
    const art=NEWSLETTER_BANNER_ART.find(a=>a.key===preset.key);
    const image=await readFile(new URL('../admin-site/assets/newsletter-banners/'+art.path.split('/').pop(),import.meta.url));
    assert.equal(image.readUInt16BE(0),0xffd8);
    assert.ok(art.alt);
  }
});

test('one click target per banner, protected theme colors and AI credit in all formats',()=>{
  const group=block(item({mode:'art',motif:'mitglied',ai:false}),item({mode:'art',motif:'winter',...NEWSLETTER_BANNER_PRESETS[1]}),item(NEWSLETTER_BANNER_PRESETS[2]));
  const single=block(item({title:'Unser <Platz>',url:'/verein/termine/?a=2&b=3',copy:'<b>Hallo</b>'}));
  const order=['banner:'+group.id,'own:lead','banner:'+single.id,'block:announcements'];
  const snapshot={...issue,brand:{color_scheme:SUITE_BRAND_PALETTES.find(p=>p.key==='bsv_white').colors},
    newsletter_settings:{...settings(single,group),layoutOrder:order}};
  assert.deepEqual(newsletterLayout(snapshot).slice(0,3).map(i=>i.type),['bannerGroup','article','banner']);
  const mail=renderEditorialNewsletter(snapshot,newsletterTemplate,{preview:false});
  assert.equal(mail.text.match(/KI-generiertes Bild/g).length,2);
  assert.ok(mail.text.indexOf('Mitglied werden') < mail.text.indexOf('Bericht aus dem Verein.'));
  assert.ok(mail.text.indexOf('Bericht aus dem Verein.') < mail.text.indexOf('Unser <Platz>'));
  assert.ok(mail.text.includes('https://bsvnordstern.de/verein/termine/?a=2&b=3'));
  for(const html of [mail.html,renderNewsletterReader(snapshot,newsletterTemplate)]) {
    const $=load(html);
    assert.deepEqual($('[data-newsletter-layout]').map((_,el)=>$(el).attr('data-newsletter-layout')).get().slice(0,4),order);
    const cards=$('.newsletter-banner-cell');
    assert.equal(cards.length,4);
    assert.equal(cards.find('img').length,2);
    assert.match(cards.first().find('img').attr('src'),/\/brand\/banners\/mitglied-v1\.jpg$/);
    assert.match(cards.eq(1).find('img').attr('src'),/\/brand\/themes\/winter-v\d+\.png$/);
    assert.deepEqual(cards.find('a').map((_,el)=>$(el).attr('href')).get().slice(0,3),NEWSLETTER_BANNER_PRESETS.map(p=>p.url));
    assert.equal(cards.text().match(/KI-generiertes Bild/g).length,2);
    assert.match(cards.first().attr('style'),/background-color:#f4d638;color:#092f20;/);
    assert.equal(cards.last().find('b').length,0);
    assert.match(cards.last().text(),/<b>Hallo<\/b>/);
  }
});

test('hiding a group removes its entire contents and deleting it prunes only its own layout entries',()=>{
  const a=block(item({title:'Nur intern'}),item({title:'Geheim'})),b=block(item());
  const layoutOrder=['banner:'+a.id,'own:lead','banner:'+b.id];
  const snapshot={...issue,newsletter_settings:{...settings(a,b),layoutOrder}};
  snapshot.newsletter_settings.layoutHidden=newsletterLayoutVisibility(snapshot,{key:layoutOrder[0],hidden:true});
  assert.doesNotMatch(JSON.stringify(newsletterVisibleSnapshot(snapshot)),/Nur intern|Geheim/);
  const mail=renderEditorialNewsletter(snapshot,newsletterTemplate,{preview:false});
  assert.doesNotMatch(mail.html+mail.text,/Nur intern|Geheim/);
  const updated=newsletterBannerSettings(snapshot,[b]);
  assert.deepEqual(updated.layoutOrder,layoutOrder.slice(1));
  assert.deepEqual(updated.layoutHidden,[]);
});

test('banner input rejects invalid links, image references, colors, empty groups and duplicate ids',()=>{
  for(const url of ['','//other.example','https://user:pass@example.org','javascript:alert(1)','data:text/html,test','/\\other.example','/<script>','bad']) assert.throws(()=>newsletterBannerUrl(url));
  const banner=item();
  assert.throws(()=>settings(block()));
  assert.throws(()=>settings(block(banner,banner)));
  for(const fields of [{background:'red;position:fixed'},{mode:'upload',photo_path:'foreign.jpg',alt:'Foto'},{mode:'art',motif:'nope'},{title:' '},{button:''},{url:'mailto:info@example.org'}]) assert.throws(()=>settings(block(item(fields))));
});
