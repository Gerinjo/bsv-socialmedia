import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {load} from 'cheerio';
import {initWasm,Resvg} from '@resvg/resvg-wasm';
import {BSV_LIGHT_HEADER,BSV_LIGHT_HEADER_V1_IMAGE,BSV_LIGHT_HEADER_SVG,BSV_LIGHT_EMAIL_OVERLAY_SVG} from '../src/christmas-header.mjs';
import {bsvEmailHeader} from '../src/club-email.mjs';
import {SUITE_BRAND_PALETTES} from '../src/suite-brand.mjs';
import {adaptLightNewsletterHeader,renderEditorialNewsletter,renderNewsletterHeader} from '../src/newsletter.mjs';
import {newsletterTemplate} from '../src/newsletter-template.mjs';

const issue={kind:'newsletter',title:'BSV Newsletter 12/26',publishes_on:'2026-12-20',
  brand:{color_scheme:SUITE_BRAND_PALETTES.find(p=>p.key==='bsv_white').colors,theme_key:'winter'},
  articles:[{title:'Vereinsleben',status:'ready',body:'Unsere Vereinsfarben bleiben erhalten.'}]};

test('light newsletter always puts live text and transparent ornaments over an independent solid HTML background',()=>{
  const header=renderNewsletterHeader(issue,newsletterTemplate);
  const {html}=renderEditorialNewsletter(issue,newsletterTemplate,{preview:false});
  for (const document of [header,html]){
    const $=load(document), cell=$('.newsletter-light-header');
    assert.equal(cell.length,1);
    assert.equal(cell.attr('bgcolor'),'#ffffff');
    assert.doesNotMatch(cell.attr('style'),/background-image/);
    assert.equal(cell.children('table').attr('background'),BSV_LIGHT_HEADER.image);
    assert.equal(cell.find('h1').text(),issue.title);
    assert.match($('style').text(),/@media \(prefers-color-scheme: dark\)/);
    assert.match($('style').text(),/\[data-ogsc\] \.newsletter-light-header/);
    assert.equal(adaptLightNewsletterHeader(document),document);
  }
  const normal=renderNewsletterHeader({...issue,brand:null},newsletterTemplate);
  assert.doesNotMatch(normal,/newsletter-light-header/);
  assert.equal(adaptLightNewsletterHeader(normal),normal);
});

test('legacy adaptation preserves editorial content, all links and the rest of the approved message',()=>{
  const opening=bsvEmailHeader({colors:{...BSV_LIGHT_HEADER,image:BSV_LIGHT_HEADER_V1_IMAGE},width:960,
    contentHtml:'<h1>Dezember 2026</h1>',followingHtml:'<p>Text mit <a href="https://example.org/">Link</a></p>'});
  const old='<head><style>body{margin:0}</style></head><!--newsletter-header:start-->'+opening+'<!--newsletter-header:end-->footer '+BSV_LIGHT_HEADER_V1_IMAGE;
  const updated=adaptLightNewsletterHeader(old);
  assert.ok(updated.includes('class="newsletter-light-header"'));
  assert.ok(updated.includes('src="'+BSV_LIGHT_HEADER.image+'"'));
  const suffix=html=>html.slice(html.indexOf('<td class="event-header-gutter"'));
  assert.equal(suffix(updated),suffix(old));
  assert.equal(adaptLightNewsletterHeader(updated),updated);
});

test('white and dark backgrounds meet the contrast target across all wave and line pixels',async t=>{
  await initWasm(await readFile(new URL('../node_modules/@resvg/resvg-wasm/index_bg.wasm',import.meta.url)));
  function pixels(svg,background){
    const resvg=new Resvg(svg,{background}),image=resvg.render();
    try {return image.pixels.slice();} finally {image.free();resvg.free();}
  }
  const original=pixels(BSV_LIGHT_HEADER_SVG,'#ffffff');
  const light=pixels(BSV_LIGHT_EMAIL_OVERLAY_SVG,'#ffffff');
  const dark=pixels(BSV_LIGHT_EMAIL_OVERLAY_SVG,'#102e22');
  const linear=Array.from({length:256},(_,i)=>i/255<=.04045?i/255/12.92:((i/255+.055)/1.055)**2.4);
  const luminance=(rgb,i=0)=>.2126*linear[rgb[i]]+.7152*linear[rgb[i+1]]+.0722*linear[rgb[i+2]];
  let low=1,high=0,delta=0;
  for(let i=0;i<light.length;i+=4){
    for(let n=i;n<i+3;n++) delta=Math.max(delta,Math.abs(original[n]-light[n]));
    low=Math.min(low,luminance(light,i));
    high=Math.max(high,luminance(dark,i));
  }
  const lightRatio=(low+.05)/(luminance([22,79,50])+.05);
  const darkRatio=(luminance([189,232,204])+.05)/(high+.05);
  t.diagnostic('Max. channel change '+delta+', minimum contrast '+lightRatio.toFixed(2)+' (light), '+darkRatio.toFixed(2)+' (dark)');
  assert.ok(lightRatio>=4.5 && darkRatio>=4.5);
  assert.ok(delta<=4);
});
