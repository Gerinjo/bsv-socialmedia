import test from 'node:test';
import assert from 'node:assert/strict';
import {newsletterStadiumArchive,selectNewsletterStadiumCover,normalizeNewsletterStadiumIssue} from '../src/newsletter-stadium-cover.mjs';
const older='10000000-0000-4000-8000-000000000001';
const latest='20000000-0000-4000-8000-000000000002';
const publication=(id,version,published_at,title)=>({issue_id:id,issue_version:version,published_at,snapshot:{id,kind:'stadium',title,publishes_on:published_at.slice(0,10),cover_path:id+'/cover.jpg',articles:[{body:'PRIVATE BODY'}]}});
const source=[publication(older,1,'2026-09-01T12:00:00Z','Älteres Heft'),publication(latest,1,'2026-10-01T12:00:00Z','Alte Fassung'),publication(latest,3,'2026-11-01T12:00:00Z','Veröffentlichte Ausgabe')];
test('only published Suite stadium editions enter the selector, newest first and once per issue',()=>{
 const covers=newsletterStadiumArchive([...source,{...source[0],published_at:null},{...source[0],issue_id:'draft'}, {...source[0],snapshot:{...source[0].snapshot,kind:'newsletter'}}]);
 assert.deepEqual(covers.map(cover=>[cover.id,cover.version]),[[latest,3],[older,1]]);
 assert.equal(covers[0].url,`https://suite.bsvnordstern.de/stadionheft/${latest}?version=3`);
 assert.equal(covers[0].title,'Veröffentlichte Ausgabe');
 assert.doesNotMatch(JSON.stringify(covers),/PRIVATE BODY|cover_path|Homepage|github/);
});
test('the latest Suite issue is the default and older selected issues stay explicit',()=>{
 const covers=newsletterStadiumArchive(source);
 assert.equal(selectNewsletterStadiumCover(covers).id,latest);
 assert.equal(selectNewsletterStadiumCover(covers,older).id,older);
 assert.equal(selectNewsletterStadiumCover([]),null);
 assert.throws(()=>selectNewsletterStadiumCover(covers,'30000000-0000-4000-8000-000000000003'),/nicht als veröffentlichte Ausgabe/);
 for(const value of ['https://example.org','../private',true])assert.throws(()=>selectNewsletterStadiumCover(covers,value),/Club Suite/);
});
test('old website issue slugs migrate to the latest internal edition without external lookups',()=>{
 const covers=newsletterStadiumArchive(source);
 assert.equal(normalizeNewsletterStadiumIssue('2026-27-ausgabe-5'),'');
 assert.equal(selectNewsletterStadiumCover(covers,'2026-27-ausgabe-5').id,latest);
 assert.equal(selectNewsletterStadiumCover([],'2026-27-ausgabe-5'),null);
});
