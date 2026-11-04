import test from 'node:test';import assert from 'node:assert/strict';
import {contractPortalBatches,contractPortalStatus,validateWaiverDraft,contractProgressState,validatePortalSubmission,validateContractInk,contractEvidencePages,contractGuardianConsentPages} from '../src/trainer-contract-portal.mjs';
const strokes=[[[.1,.5],[.2,.3],[.3,.6],[.4,.2],[.5,.5]]];
const snapshot={name:'Example Coach',teamName:'C1',season:'2026/2027',start:'2026-07-01',end:'2027-06-30',paidMonths:[7,9,10,11,1,2,3,4,5,6],monthlyCents:10000,birthDate:'1990-01-01'};
const c={id:'test',status:'issued',snapshot,season:snapshot.season,signatures:[]};
test('maturity opens a decision period rather than a one-day submission deadline',()=>{
 const b=contractPortalBatches(snapshot)[0];assert.equal(b.availableFrom,'2026-11-26');assert.equal(b.timelyUntil,'2027-11-26');
 assert.equal(contractPortalBatches({...snapshot,start:'2026-11-30'})[0].availableFrom,'2026-11-30');
 const body={part:'waiver_november',confirmed:true,place:'Radolfzell',strokes,values:{choice:'payout'}};
 for(const today of ['2026-11-27','2027-01-15','2027-12-01'])assert.equal(validatePortalSubmission(body,c,{today}).values.payoutCents,40000);
});
test('one personal signature is not a completed minor contract; guardian consent is separate from all four electronic signatures',()=>{
 const minor={...c,snapshot:{...snapshot,birthDate:'2010-01-01',guardianName:'Example Guardian'},signatures:[{part:'agreement'}]};
 assert.equal(contractPortalStatus(minor).guardianRequired,true);assert.equal(contractPortalStatus(minor).trainerComplete,false);assert.equal(contractPortalStatus(minor).readyForFinalization,false);
 const complete={...minor,signatures:['agreement','allowance','conduct','club'].map(part=>({part}))};
 assert.equal(contractPortalStatus(complete).readyForFinalization,false);assert.equal(contractPortalStatus({...complete,guardianConfirmed:true}).readyForFinalization,true);
 const template=contractGuardianConsentPages({...minor,documentHash:'a'.repeat(64)});assert.equal(template[0].blocks.filter(b=>b.kind==='signature').length,2);assert.ok(!template[0].blocks.some(b=>b.kind==='ink'));assert.match(JSON.stringify(template),/keinen Verzicht/);assert.match(JSON.stringify(template),/Vertretungsvollmacht/);
});
test('portal retains fixed November/March/June batches and removes periods before employment',()=>{assert.deepEqual(contractPortalBatches(snapshot).map(b=>b.amount),[40000,30000,30000]);assert.deepEqual(contractPortalBatches({...snapshot,start:'2027-01-01'}).map(b=>b.key),['maerz','juni']);});
test('waivers cannot precede maturity or employment and require exactly one valid monetary choice',()=>{const body={part:'waiver_november',confirmed:true,place:'Radolfzell',strokes,values:{choice:'partial',payoutCents:15000}};assert.throws(()=>validatePortalSubmission(body,c,{today:'2026-11-25'}));const r=validatePortalSubmission(body,c,{today:'2026-11-26'});assert.equal(r.values.waivedCents,25000);for(const choice of ['constructor','toString','bad',null])assert.throws(()=>validatePortalSubmission({...body,values:{choice}},c,{today:'2026-12-01'}));assert.throws(()=>validatePortalSubmission(body,{...c,snapshot:{...snapshot,start:'2026-11-30'}},{today:'2026-11-27'}));});
test('all three explicit trainer signatures, club and guardian approval determine completion',()=>{const signatures=['agreement','allowance','conduct','club'].map(part=>({part})),signed={...c,signatures};assert.equal(contractPortalStatus(signed).readyForFinalization,true);assert.equal(contractPortalStatus({...signed,status:'cancelled'}).contractComplete,false);assert.equal(contractPortalStatus({...signed,snapshot:{...snapshot,birthDate:'2010-01-01'}}).contractComplete,false);assert.equal(contractPortalStatus({...signed,snapshot:{...snapshot,birthDate:'2010-01-01'},guardianConfirmed:true}).readyForFinalization,true);});
test('signature validation rejects clicks, nonfinite coordinates and inherited document keys',()=>{for(const ink of [[],[[[.1,.1]]],[[[.1,.1],[Infinity,0]]]])assert.throws(()=>validateContractInk(ink));assert.equal(validateContractInk(strokes)[0].length,5);assert.throws(()=>validatePortalSubmission({part:'constructor',confirmed:true,place:'Radolfzell',strokes},c));assert.throws(()=>validatePortalSubmission({part:'allowance',confirmed:true,place:'Radolfzell',strokes,values:{2026:0}},c));});
test('individual proof retains declared years, actual timestamps and a visible drawn signature',()=>{const s={part:'allowance',values:{2026:0,2027:10000},signed_at:'2026-11-03T10:00:00Z',place:'Radolfzell',strokes,evidence_hash:'a'.repeat(64)};const pages=contractEvidencePages(c,[s]);assert.ok(pages[0].blocks.some(b=>b.kind==='ink'));assert.match(JSON.stringify(pages),/100,00/);assert.match(JSON.stringify(pages),/Europe\/Berlin/);});

test('a minor needs block-specific consent for the actual gift while a full payout request remains available',()=>{const minor={...c,snapshot:{...snapshot,birthDate:'2010-01-01'}},body={part:'waiver_november',confirmed:true,place:'Radolfzell',strokes,values:{choice:'donate'}};assert.throws(()=>validatePortalSubmission(body,minor,{today:'2026-11-26'}),/gesonderte Zustimmung/);assert.equal(validatePortalSubmission({...body,values:{choice:'payout'}},minor,{today:'2026-11-26'}).values.waivedCents,0);const consent={...minor,guardianConsents:{waiver_november:{maxWaiverCents:10000}}};assert.throws(()=>validatePortalSubmission(body,consent,{today:'2026-11-26'}));assert.equal(validatePortalSubmission({...body,values:{choice:'partial',payoutCents:30000}},consent,{today:'2026-11-26'}).values.waivedCents,10000);});

const signedParts=n=>['agreement','allowance','conduct','club'].slice(0,n).map(part=>({part}));
test('four-signature progress follows the current viewer through trainer and club turns',()=>{
 for(let n=0;n<=3;n++){
  const record={...c,signatures:signedParts(n),canCountersign:true};
  const trainer=contractProgressState(record),club=contractProgressState(record,{administrator:true});
  assert.equal(trainer.count,n);assert.equal(club.count,n);
  assert.equal(trainer.state,n<3?'action':'waiting');assert.equal(club.state,n<3?'waiting':'action');
 }
 assert.match(contractProgressState({...c,signatures:signedParts(3)}).message,/Verein muss gegenzeichnen/);
 assert.match(contractProgressState({...c,signatures:signedParts(3),canCountersign:true},{administrator:true}).message,/Du bist dran.*gegenzeichnen/);
 for(const canCountersign of [false,undefined])assert.equal(contractProgressState({...c,signatures:signedParts(3),canCountersign},{administrator:true}).state,'waiting');
 assert.equal(contractProgressState({...c,status:'draft'}).state,'inactive');
 assert.equal(contractProgressState({...c,status:'cancelled',signatures:signedParts(4)}).state,'inactive');
});
test('directory summaries and full records agree; waivers never count as contract signatures',()=>{
 const full={...c,signatures:[...signedParts(3),{part:'waiver_november',values:{choice:'donate'}}],canCountersign:true};
 const summary={status:'issued',signatureCount:3,clubComplete:false,canCountersign:true};
 for(const administrator of [true,false]){
  const a=contractProgressState(full,{administrator}),b=contractProgressState(summary,{administrator});
  assert.equal(a.count,b.count);assert.equal(a.state,b.state);assert.equal(a.message,b.message);
 }
 assert.equal(contractProgressState({...summary,clubComplete:true}).count,4);
 assert.equal(contractProgressState({...c,status:'signed',hasSignedDocument:true,signatures:[]}).count,4);
 // A duplicate part cannot inflate the visible count.
 assert.equal(contractProgressState({...c,signatures:[{part:'agreement'},{part:'agreement'}]}).count,1);
});
test('four signatures do not imply a completed minor contract or sealed PDF',()=>{
 const minor={...c,snapshot:{...snapshot,birthDate:'2010-01-01'},signatures:signedParts(4)};
 const waiting=contractProgressState(minor),admin=contractProgressState(minor,{administrator:true});
 assert.equal(waiting.count,4);assert.equal(waiting.state,'waiting');assert.match(waiting.message,/Elternzustimmung/);assert.equal(admin.state,'action');
 assert.match(contractProgressState({...minor,guardianConfirmed:true},{administrator:true}).message,/Dokumente aktualisieren/);
 assert.equal(contractProgressState({...minor,guardianConfirmed:true,status:'signed',hasSignedDocument:true}).state,'complete');
});
test('payout progress distinguishes future dates, personal tasks and completed decisions',()=>{
 const record={...c,status:'signed',hasSignedDocument:true};
 for(const administrator of [false,true])assert.equal(contractProgressState(record,{administrator,today:'2026-11-25'}).batches[0].state,administrator?'waiting':'action');
 assert.equal(contractProgressState(record,{today:'2026-11-26'}).batches[0].state,'action');
 assert.equal(contractProgressState(record,{administrator:true,today:'2026-11-26'}).batches[0].state,'waiting');
 assert.equal(contractProgressState(c,{today:'2026-12-01'}).batches[0].state,'inactive');
 assert.equal(contractProgressState({...record,signatures:[{part:'waiver_november',values:{choice:'donate'}}]},{administrator:true,today:'2026-12-01'}).batches[0].state,'complete');
 const partYear={...record,snapshot:{...snapshot,start:'2027-01-01'}};
 assert.equal(contractProgressState(partYear).batches[0].notRequired,true);assert.equal(contractProgressState(partYear).batches[0].state,'complete');
});

test('an early editable choice is an unsigned draft, never a future-dated signature',()=>{
 const record={...c,status:'signed',hasSignedDocument:true};
 const body={part:'waiver_november',values:{choice:'partial',payoutCents:10000},signedAt:'2026-11-26',plannedFor:'2099-01-01',strokes};
 const draft=validateWaiverDraft(body,record,{today:'2026-11-04'});
 assert.equal(draft.values.payoutCents,10000);assert.equal(draft.values.waivedCents,30000);assert.equal(draft.values.due,'2026-11-26');assert.equal(draft.signedAt,undefined);assert.equal(draft.strokes,undefined);assert.equal(draft.plannedFor,undefined);
 for(const today of ['2026-11-26','2026-11-27'])assert.throws(()=>validateWaiverDraft(body,record,{today}),/Stichtag/);
 for(const choice of ['constructor','wrong',null])assert.throws(()=>validateWaiverDraft({...body,values:{choice}},record,{today:'2026-11-04'}));
 assert.throws(()=>validateWaiverDraft(body,c,{today:'2026-11-04'}),/Vertrag/);
 assert.throws(()=>validateWaiverDraft(body,{...record,signatures:[{part:'waiver_november'}]},{today:'2026-11-04'}),/unterschrieben/);
 assert.throws(()=>validatePortalSubmission({...body,confirmed:true,place:'Radolfzell'},record,{today:'2026-11-04'}),/Fälligkeit/);
});
test('the final personal signature confirms the frozen choice and retains normal minor consent checks',()=>{
 const body={part:'waiver_november',values:{choice:'partial',payoutCents:10000},confirmed:true,place:'Radolfzell',strokes},record={...c,status:'signed',hasSignedDocument:true};
 const values=validateWaiverDraft(body,record,{today:'2026-11-25'}).values,withDraft={...record,waiverDrafts:{waiver_november:{...values,plannedFor:'2026-11-26'}}};
 assert.equal(validatePortalSubmission(body,withDraft,{today:'2026-11-26'}).values.waivedCents,30000);
 assert.throws(()=>validatePortalSubmission({...body,values:{choice:'payout'}},withDraft,{today:'2026-11-26'}),/gesperrt/);
 assert.equal(contractProgressState(withDraft,{today:'2026-11-25'}).batches[0].state,'inactive');
 assert.equal(contractProgressState(withDraft,{today:'2026-11-26'}).batches[0].state,'action');
 const minor={...withDraft,snapshot:{...snapshot,birthDate:'2010-01-01'}};
 assert.equal(validateWaiverDraft(body,minor,{today:'2026-11-25'}).values.payoutCents,10000);
 assert.throws(()=>validatePortalSubmission(body,minor,{today:'2026-11-26'}),/gesonderte Zustimmung/);
});
