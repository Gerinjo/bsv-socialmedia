import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SUITE_BRAND_DEFAULT,SUITE_BRAND_PALETTES,SUITE_PRIDE_RIBBON,suiteBrandColors,suiteBrandPalette,suiteBrandRibbon,suiteBrandVariables,suiteBrandBackgroundText,suiteBrandTextOn} from '../src/suite-brand.mjs';
import {BRAND_PREVIEWS,brandPreviewSvg,brandLetterHtml} from '../src/brand-preview.mjs';
import {renderEditorialNewsletter} from '../src/newsletter.mjs';
import {renderEditorialMagazine} from '../src/stadium-reader.mjs';
import {BSV_LIGHT_HEADER} from '../src/christmas-header.mjs';
const template=await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8');
test('seasonal suggestions and BSV schemes provide validated colors with readable text pairs',()=>{
 assert.equal(SUITE_BRAND_PALETTES.length,10);assert.equal(new Set(SUITE_BRAND_PALETTES.map(p=>p.key)).size,10);
 assert.deepEqual(SUITE_BRAND_PALETTES.find(p=>p.key==='bsv').colors,SUITE_BRAND_DEFAULT);
 const luminance=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 for(const palette of SUITE_BRAND_PALETTES){
  const colors=suiteBrandColors(palette.colors);assert.equal(suiteBrandPalette(colors)?.key,palette.key);
  const hero=suiteBrandBackgroundText(colors);
  for(const fg of Object.values(hero)){const pair=[luminance(fg),luminance(colors.background)].sort((a,b)=>a-b);assert.ok((pair[1]+.05)/(pair[0]+.05)>=4.5,`${palette.key}: hero text`);}
  for(const [fg,bg] of [['surface','panel'],['ink','surface'],['ink','primary'],['muted','panel']]){
   const levels=[luminance(colors[fg]),luminance(colors[bg])].sort((a,b)=>a-b);assert.ok((levels[1]+.05)/(levels[0]+.05)>=4.5,`${palette.key}: ${fg}/${bg}`);
  }
  const accentText=suiteBrandTextOn(colors.accent,colors.ink),levels=[luminance(accentText),luminance(colors.accent)].sort((a,b)=>a-b);assert.ok((levels[1]+.05)/(levels[0]+.05)>=4.5,`${palette.key}: accent text`);
  for(const media of BRAND_PREVIEWS)assert.ok(brandPreviewSvg(media.key,colors).includes(colors.panel));
 }
 const draft={...SUITE_BRAND_PALETTES[1].colors,panel:'#123456'};assert.equal(suiteBrandPalette(draft),null);assert.notEqual(SUITE_BRAND_PALETTES[1].colors.panel,draft.panel);
});
test('white BSV palette uses neutral surfaces and a readable dark-green accent across previews and exports',()=>{
 const palette=SUITE_BRAND_PALETTES.find(p=>p.key==='bsv_white'),colors=palette.colors;
 assert.equal(colors.background,'#ffffff');assert.equal(colors.accent,'#164f32');assert.equal(suiteBrandTextOn(colors.accent,colors.ink),'#ffffff');
 for(const media of BRAND_PREVIEWS){const svg=brandPreviewSvg(media.key,colors);assert.ok(svg.includes('#164f32'));assert.match(svg,/(?:#ffffff|fill="white")/);assert.ok(!svg.includes('#f4d638'));}
 const mail=renderEditorialNewsletter({kind:'newsletter',title:'Weiß & Dunkelgrün',publishes_on:'2027-04-01',brand:{color_scheme:colors,theme_key:'football'},articles:[{title:'Neuigkeiten',body:'Ein weißes Farbschema mit dunkelgrünen Akzenten.',status:'ready'}]},template,{preview:false});
 const header=mail.html.match(/<!--newsletter-header:start-->[\s\S]*?<!--newsletter-header:end-->/)?.[0];assert.ok(header);assert.match(header,/bgcolor="#ffffff"/);assert.match(header,/color:#26332c/);assert.match(header,/solid #164f32/);assert.doesNotMatch(header,/email-header-organic|#f4d638/);assert.doesNotMatch(mail.html,/<svg|<script/);
 assert.ok(header.includes(`background="${BSV_LIGHT_HEADER.image}"`));
 assert.ok(header.includes(`src="${BSV_LIGHT_HEADER.image}"`));
 assert.match(brandLetterHtml(colors),/background:#164f32/);
 const magazine=renderEditorialMagazine({kind:'stadium',title:'Unser Verein',publishes_on:'2027-04-01',brand:{color_scheme:colors},articles:[]},false);
 assert.match(magazine,/#cover\{background:#ffffff;color:#26332c\}/);assert.match(magazine,/\.cover-headline,\.cover-headline em\{color:#f5f6f5\}/);assert.match(magazine,/\.cover-edition\{color:#ffffff\}/);
 assert.match(magazine,/#cover\.light-cover \.masthead\{background:#ffffff url\("data:image\/svg\+xml,/);
});
test('CSD rainbow is retained by all preview and download formats and by frozen newsletter and magazine colors',()=>{
 const colors=SUITE_BRAND_PALETTES.find(p=>p.key==='pride').colors;
 assert.deepEqual(suiteBrandRibbon(colors),SUITE_PRIDE_RIBBON);assert.match(suiteBrandVariables(colors)['--brand-ribbon'],/linear-gradient/);
 const snapshot={kind:'newsletter',title:'Vielfalt im Verein',publishes_on:'2027-06-01',brand:{color_scheme:colors,theme_key:'football'},articles:[{title:'Gemeinsam',body:'Alle sind willkommen.',status:'ready'}]};
 const mail=renderEditorialNewsletter(snapshot,template,{preview:false});
 const magazine=renderEditorialMagazine({...snapshot,id:'pride-test',kind:'stadium'},false);
 const outputs=[...BRAND_PREVIEWS.map(media=>brandPreviewSvg(media.key,colors)),brandLetterHtml(colors),mail.html,magazine];
 for(const output of outputs)for(const color of SUITE_PRIDE_RIBBON)assert.ok(output.includes(color),color);
 assert.match(mail.html,/data-brand-ribbon/);assert.doesNotMatch(mail.html,/<svg|<script|data:image/);
 assert.equal(suiteBrandVariables(SUITE_BRAND_DEFAULT)['--brand-ribbon-height'],'0px');
 assert.deepEqual(suiteBrandRibbon({...colors,accent:'#ffffff'}),[]);
 assert.doesNotMatch(renderEditorialNewsletter({...snapshot,brand:{color_scheme:SUITE_BRAND_DEFAULT}},template,{preview:false}).html,/data-brand-ribbon/);
});

test('light BSV mail retains the organic system header and readable palette footer',()=>{
 const colors=SUITE_BRAND_PALETTES.find(p=>p.key==='bsv_light').colors;
 const mail=renderEditorialNewsletter({kind:'newsletter',title:'Unser Verein',publishes_on:'2027-04-01',brand:{color_scheme:colors,theme_key:'girls_day'},articles:[{title:'Wiesengrün',body:'Unsere Farbe #092f20 bleibt im Text.',status:'ready'}]},template,{preview:false});
 assert.match(mail.html,/class="[^"]*headline"[^>]*color:#ffffff/);
 assert.match(mail.html,/background-image:url\('https:\/\/bsvnordstern.de\/images\/onboarding\/email-header-organic.png'\)/);
 assert.match(mail.html,new RegExp(`padding:28px 40px;background-color:${colors.background}`));
 assert.match(mail.html,new RegExp(`color:${colors.ink};font-size:13px;line-height:21px;`));
 assert.match(mail.html,/Unsere Farbe #092f20 bleibt im Text\./);assert.match(mail.html,/KI-generierte Illustration/);assert.doesNotMatch(mail.html,/\{\{THEME_CAPTION\}\}|<svg|data:image/);
});
