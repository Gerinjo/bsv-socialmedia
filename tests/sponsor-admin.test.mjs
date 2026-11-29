import vm from 'node:vm';
import {createSponsorEditor} from '../admin-site/sponsor-editor.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {resolveSuiteRoute} from '../src/suite-navigation.mjs';

const adminSource = readFileSync(new URL('../admin-site/admin-page.html', import.meta.url), 'utf8');
const apiSource = readFileSync(new URL('../supabase/functions/social-media-admin-api/index.ts', import.meta.url), 'utf8');
const feedSource = readFileSync(new URL('../supabase/functions/website-sponsor-feed/index.ts', import.meta.url), 'utf8');
const migrationSource = readFileSync(new URL('../supabase/migrations/20260904125648_add_sponsor_type_display_weight.sql', import.meta.url), 'utf8');

test('sponsor logo upload preserves SVG originals and validates them on the server', () => {
  assert.match(adminSource, /accept="image\/png,image\/jpeg,image\/webp,image\/svg\+xml,\.svg"/);
  assert.match(adminSource, /prepareSvgSource\(await file.text\(\)/);
  assert.match(adminSource, /const originalDataUrl=sourceDataUrl/);
  assert.match(apiSource, /\['image\/svg\+xml', 'svg'\]/);
  assert.equal((apiSource.match(/prepareSvgSource\(source, parser, new XMLSerializer\(\)\)/g)||[]).length, 2);
});

test('sponsor type display weight is maintained by the backend and exported to the website', () => {
  assert.match(migrationSource, /display_weight smallint not null default 1/);
  assert.match(migrationSource, /check \(display_weight between 1 and 3\)/);
  assert.match(adminSource, /name="displayWeight"/);
  assert.match(apiSource, /display_weight: displayWeight/);
  assert.match(apiSource, /displayWeight < 1 \|\| displayWeight > 3/);
  assert.match(feedSource, /displayWeight: sponsorType\.display_weight/);
  assert.match(feedSource, /sortOrder: sponsorType\.sort_order/);
});

test('opening Sponsoring defaults to the sponsor overview section', () => {
  assert.equal(resolveSuiteRoute('sponsoring').adminSection,'sponsors');
  assert.equal(resolveSuiteRoute('sponsoring',{adminSection:'assignments'}).adminSection,'assignments');
});

test('sponsor overview prioritizes incomplete partners and collapses approved partners', () => {
  const predicate = adminSource.split('\n').find(line => line.trimStart().startsWith('function sponsorNeedsAttention('));
  const needsAttention = vm.runInNewContext(predicate + '; sponsorNeedsAttention');
  assert.equal(needsAttention({logo_status:'approved',magazine_ad_status:'missing'}),false);
  assert.equal(needsAttention({logo_status:'approved',magazine_ad_status:'needs_review'}),true);
  assert.equal(needsAttention({logo_status:'approved',magazine_ad_status:'approved'}),false);
  assert.equal(needsAttention({logo_status:'missing',magazine_ad_status:'approved'}),true);
  const editor=createSponsorEditor({esc:value=>String(value),contractStatus:()=>({label:'Offen'})});
  const clean=editor.html({id:'partner',name:'Partner',logo_status:'approved'},false);
  assert.doesNotMatch(clean.match(/<details[^>]+>/)[0],/ open/);
  assert.match(editor.html({id:'partner',name:'Partner',logo_status:'approved'},true).match(/<details[^>]+>/)[0],/ open/);
  assert.match(adminSource, /sponsorGroupHtml\('Noch zu bearbeiten',incomplete,true\)/);
  assert.match(adminSource, /sponsorGroupHtml\('Freigegebene Partner',approved,false\)/);
  assert.match(adminSource, /sort\(\(a,b\)=>a\.name\.localeCompare\(b\.name,'de'/);
});

test('sponsor search stays above the list and filters it live', () => {
  assert.ok(adminSource.indexOf('id="sponsorSearch"') < adminSource.indexOf('id="newSponsorForm"'));
  assert.ok(adminSource.indexOf('id="sponsorSearch"') < adminSource.indexOf('id="sponsorList"'));
  assert.match(adminSource, /querySelector\('#sponsorSearch'\)\.oninput=renderSponsors/);
  assert.match(adminSource, /sponsors\.length\+' von '\+allSponsors\.length\+' Partnern angezeigt'/);
});
