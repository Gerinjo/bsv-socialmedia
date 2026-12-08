import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BSV_THEMES,suiteBrandTheme,brandThemeSvg} from '../src/brand-themes.mjs';
import {BRAND_PREVIEWS,brandPreviewSvg,brandLetterHtml} from '../src/brand-preview.mjs';
import {SUITE_BRAND_DEFAULT,SUITE_BRAND_PALETTES} from '../src/suite-brand.mjs';
import {BRAND_THEME_VERSIONS} from '../src/brand-theme-versions.mjs';
import {renderEditorialNewsletter} from '../src/newsletter.mjs';
import {renderEditorialMagazine} from '../src/stadium-reader.mjs';
import {BSV_CHRISTMAS_HEADER,BSV_LIGHT_HEADER} from '../src/christmas-header.mjs';
const colors={...SUITE_BRAND_DEFAULT,panel:'#204870',accent:'#dfab23',surface:'#fefcfa'};
test('themes reject URLs and injected SVG or CSS',()=>{
 assert.throws(()=>suiteBrandTheme('<img src=x>'));
 assert.throws(()=>brandThemeSvg('christmas',{panel:'red" onload="alert(1)'}));
 assert.throws(()=>brandPreviewSvg('homepage',{...colors,panel:'var(--x)'}));
 for(const theme of BSV_THEMES){
  const svg=brandThemeSvg(theme.key,colors);
  assert.match(svg,/<svg[^>]*viewBox="0 0 320 320"/);
  // SVG downloads and images must not depend on an external raster request.
  assert.match(svg,/<image href="data:image\/webp;base64,[A-Za-z0-9+/=]+"/);
  assert.doesNotMatch(svg,/href="https?:/);
 }
});
test('all four examples reflect the draft palette without mutating it',()=>{
 const before=JSON.stringify(colors);
 for(const media of BRAND_PREVIEWS){const svg=brandPreviewSvg(media.key,colors,'easter');assert.match(svg,/#204870/);assert.match(svg,/#dfab23/);assert.match(svg,/Beispielvorschau/);}
 assert.equal(JSON.stringify(colors),before);
 const html=brandLetterHtml(colors,'summer');assert.match(html,/@page\{size:A4/);assert.match(html,/<header>/);assert.match(html,/<footer>/);assert.match(html,/contenteditable="true"/);
});
test('email uses the snapshot palette and a durable PNG seasonal motif, keeping text untouched',async()=>{
 const snapshot={kind:'newsletter',title:'Farbe #092f20',publishes_on:'2026-12-01',brand:{color_scheme:colors,theme_key:'christmas'},articles:[{title:'Weihnachten',body:'Unser Text nennt #17613a.',status:'ready'}]};
 const mail=renderEditorialNewsletter(snapshot,await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8'),{preview:false});
 assert.match(mail.html,/christmas-v3\.png/);assert.match(mail.html,/<h2[^>]*color:#204870/);assert.match(mail.html,/Unser Text nennt #17613a\./);assert.match(mail.html,/Farbe #092f20/);assert.match(mail.html,/RESEND_UNSUBSCRIBE_URL/);assert.doesNotMatch(mail.html,/data:image|<svg|<script/);
 const header=mail.html.match(/<!--newsletter-header:start-->[\s\S]*?<!--newsletter-header:end-->/)[0];
 assert.ok(header.includes(`background="${BSV_CHRISTMAS_HEADER.image}"`));
 assert.ok(header.includes(`src="${BSV_CHRISTMAS_HEADER.image}"`),'Outlook receives the same artwork');
 assert.match(header,/<tr><td valign="top"[^>]*><p class="newsletter-brand"[\s\S]*?<\/p>[\s\S]*?<\/td>\s*<td class="event-header-logo-cell[^"]*"[^>]*align="right" valign="top"/);
});

test('light winter and Christmas mail put the name and crest at the top with gray ornaments',async()=>{
 const white=SUITE_BRAND_PALETTES.find(palette=>palette.key==='bsv_white').colors;
 const template=await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8');
 const snapshot={kind:'newsletter',title:'BSV Newsletter 12/26',publishes_on:'2026-12-08',articles:[]};
 for(const theme of ['winter','christmas']){
  const issue={...snapshot,brand:{color_scheme:white,theme_key:theme}};
  const render=settings=>renderEditorialNewsletter({...issue,newsletter_settings:settings},template).html;
  const header=render({}).match(/<!--newsletter-header:start-->[\s\S]*?<!--newsletter-header:end-->/)[0];
  assert.ok(header.includes(BSV_LIGHT_HEADER.image));
  assert.doesNotMatch(header,/christmas-v1\.png/);
  assert.match(header,/<td valign="top"[^>]*><p class="newsletter-brand"[^>]*>✦ NORDSTERN POST<\/p>/);
  assert.match(render({showName:false}),/<td valign="top"[^>]*><h1[^>]*>BSV Newsletter 12\/26<\/h1>/);
 }
});
test('magazine renders frozen brand without relying on the live feed',()=>{
 const html=renderEditorialMagazine({id:'design-test',title:'Weihnachtsausgabe',publishes_on:'2026-12-01',brand:{color_scheme:colors,theme_key:'christmas'},articles:[]},false);
 assert.match(html,/--green:#204870/);assert.match(html,/--yellow:#dfab23/);assert.doesNotMatch(html,/cover-photo-wrap::after/);assert.doesNotMatch(html,/social_brand_settings/);
 assert.match(html,/class="cover paper christmas-cover"/);
 assert.match(html,/#cover\.christmas-cover \.masthead\{background:#092f20 url\("data:image\/svg\+xml,/);
 assert.match(html,/text-box: trim-start cap alphabetic/);
 for(const kind of ['stadium','newsletter'])assert.match(brandPreviewSvg(kind,colors,'christmas'),/<circle cx="1222"/);
});
test('Girls Day is an independent motif with a versioned PNG for mail and self-contained previews',async()=>{
 assert.equal(suiteBrandTheme('girls_day'),'girls_day');assert.equal(BRAND_THEME_VERSIONS.girls_day,2);
 for(const media of BRAND_PREVIEWS){const svg=brandPreviewSvg(media.key,colors,'girls_day');assert.match(svg,/data:image\/webp;base64,/);assert.doesNotMatch(svg,/undefined/);assert.match(svg,/Girls’ Day/);assert.match(svg,/KI-generierte Illustration/);}
 const snapshot={kind:'newsletter',title:'Girls’ Day',publishes_on:'2027-04-01',brand:{color_scheme:colors,theme_key:'girls_day'},articles:[{title:'Gemeinsam jubeln',body:'Unser Mädchenteam freut sich.',status:'ready'}]};
 const mail=renderEditorialNewsletter(snapshot,await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8'),{preview:false});
 assert.match(mail.html,/girls_day-v2\.png/);assert.doesNotMatch(mail.html,/girls_day-v3|undefined|data:image/);assert.match(mail.html,/KI-generierte Illustration · fiktive Fußballerinnen/);
});
test('winter retains BSV dark green and exports the motif across previews, mail and letter',async()=>{
 const winter=SUITE_BRAND_PALETTES.find(palette=>palette.key==='winter').colors;
 assert.equal(winter.panel,SUITE_BRAND_DEFAULT.panel);
 assert.equal(suiteBrandTheme('winter'),'winter');assert.equal(BRAND_THEME_VERSIONS.winter,1);
 for(const media of BRAND_PREVIEWS){const svg=brandPreviewSvg(media.key,winter,'winter');assert.match(svg,/data:image\/webp;base64,/);assert.match(svg,/#164f32/);assert.doesNotMatch(svg,/undefined/);}
 assert.match(brandLetterHtml(winter,'winter'),/aria-label="Winter"/);
 const snapshot={kind:'newsletter',title:'Winter beim BSV',publishes_on:'2026-12-08',brand:{color_scheme:winter,theme_key:'winter'},articles:[{title:'Winterpause',body:'Gemeinsam durch den Winter.',status:'ready'}]};
 const mail=renderEditorialNewsletter(snapshot,await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8'),{preview:false});
 assert.match(mail.html,/winter-v1\.png/);assert.match(mail.html,/#164f32/);assert.doesNotMatch(mail.html,/undefined|data:image|<svg|<script/);
 const magazine=renderEditorialMagazine({...snapshot,id:'winter-test',kind:'stadium'},false);
 assert.match(magazine,/--green:#164f32/);assert.match(magazine,/--yellow:#ead8a4/);
 const png=await readFile(new URL('../admin-site/assets/brand-themes/winter-v1.png',import.meta.url));
 assert.equal(png.subarray(1,4).toString(),'PNG');
});
