import test from 'node:test';import assert from 'node:assert/strict';
import {trainerFinanceReport,trainerFinanceCsv,trainerFinancePaymentQueue,trainerFinancePaymentCsv} from '../src/trainer-finances.mjs';
import {createCompensationPlan,compensationKey} from '../src/trainer-compensation.mjs';
const pid='10000000-0000-4000-8000-000000000001',tid='20000000-0000-4000-8000-000000000001',cid='30000000-0000-4000-8000-000000000001';
function fixture(){const c={season:'2026/2027',asOf:'2027-07-01',canViewDecisions:true,teams:[{id:tid,slug:'u15-c1',name:'C1-Junioren'}],people:[{id:pid,name:'Example Coach',active:true}],assignments:[{teamId:tid,personId:pid,slot:'trainer',websiteRole:'Trainer'}],contracts:[]};c.plan=createCompensationPlan(c,c.season);return c;}
function contract(extra={}){return {id:cid,personId:pid,teamId:tid,slot:'trainer',name:'Example Coach',status:'signed',snapshot:{season:'2026/2027',start:'2026-07-01',end:'2027-06-30',monthlyCents:10001,paidMonths:[7,9,10,11,1,2,3,4,5,6],role:'Trainer',teamName:'C1-Junioren'},declarations:[],...extra};}
test('binding snapshots replace plan positions and split signed partial decisions in exact cents',()=>{const c=fixture();c.contracts=[contract({declarations:[{part:'waiver_november',choice:'partial',payoutCents:10000,waivedCents:30004,due:'2026-11-26',signedAt:'2026-11-26T12:00:00Z'},{part:'waiver_juni',choice:'payout',payoutCents:30003,waivedCents:0,due:'2027-06-28',signedAt:'2027-06-28T12:00:00Z'}]})];const r=trainerFinanceReport(c);assert.equal(r.rows.length,1);assert.equal(r.totals.totalMax,100010);assert.equal(r.totals.planned,0);assert.equal(r.totals.donation,30004);assert.equal(r.totals.payout,40003);assert.equal(r.totals.pending,30003);assert.equal(r.totals.cashMaximum,70006);assert.equal(r.totals.decisions,2);assert.equal(r.months.find(m=>m.month==='2027-03').pending,30003);});
test('removed or inactive assignments retain binding contract costs; cancelled decisions are excluded',()=>{const c=fixture();c.people[0].active=false;c.assignments=[];c.contracts=[contract()];assert.equal(trainerFinanceReport(c).totals.contractTotal,100010);c.contracts[0].status='cancelled';assert.equal(trainerFinanceReport(c).totals.totalMax,0);});
test('December service is due in March while the signature month is shown independently',()=>{const c=fixture();c.contracts=[contract({snapshot:{...contract().snapshot,paidMonths:[12],monthlyCents:10000},declarations:[{part:'waiver_maerz',choice:'donate',payoutCents:0,waivedCents:10000,due:'2027-03-25',signedAt:'2027-04-01T00:00:00Z'}]})];const r=trainerFinanceReport(c);assert.equal(r.months.find(m=>m.month==='2027-03').donation,10000);assert.deepEqual(r.declarationMonths.map(m=>m.month),['2027-04']);});
test('salary-only viewers do not receive invented zero donation claims or hidden contract totals',()=>{const c=fixture();c.canViewDecisions=false;c.contracts=[contract()];const r=trainerFinanceReport(c);assert.equal(r.totals.contractTotal,0);assert.equal(r.rows[0].phase,'plan');assert.match(trainerFinanceCsv(r),/Berechtigung erforderlich/);assert.ok(r.totals.totalMax>r.totals.totalMin);});
test('SG shares round per month before multiplying and nonstandard payment counts remain unscheduled',()=>{const c=fixture();c.plan.teams[tid].share=33.33;c.plan.assignments[compensationKey(c.assignments[0])]={license:'none',monthly:101,payments:10};let r=trainerFinanceReport(c);assert.equal(r.totals.totalMax,340);c.plan.assignments[compensationKey(c.assignments[0])].payments=6;r=trainerFinanceReport(c);assert.equal(r.totals.totalMax,204);assert.equal(r.quality.unscheduled,1);assert.equal(r.months.reduce((s,m)=>s+m.planned,0),0);});
test('missing active rates remain explicitly unpriced and never become confirmed zero costs',()=>{const c=fixture();c.teams[0].slug='herren-1';c.plan=createCompensationPlan(c,c.season);const r=trainerFinanceReport(c);assert.equal(r.quality.unpriced,1);assert.equal(r.rows[0].unpriced,true);assert.ok(r.rows[0].issues.includes('Monatsbetrag fehlt'));});
test('role/gender filters and frozen contract categories remain stable after team changes',()=>{const c=fixture();c.contracts=[contract({snapshot:{...contract().snapshot,financialCategory:{department:'Jugend',age:'C-Jugend',gender:'Frauen / Mädchen',roleLabel:'Trainer',cooperation:'BSV-Mannschaft'}}})];c.teams[0].slug='herren-1';const r=trainerFinanceReport(c,{role:'trainer',gender:'Frauen / Mädchen',category:'gender'});assert.equal(r.rows.length,1);assert.equal(r.categories[0].label,'Frauen / Mädchen');assert.equal(r.rows[0].categorySource,'snapshot');});
test('invalid or duplicate declarations remain open rather than changing confirmed cash',()=>{const c=fixture(),d={part:'waiver_november',choice:'donate',payoutCents:0,waivedCents:40004,due:'2026-11-26',signedAt:'2026-11-26T12:00:00Z'};c.contracts=[contract({declarations:[d,d]})];const r=trainerFinanceReport(c);assert.equal(r.totals.donation,0);assert.equal(r.totals.pending,100010);assert.match(r.rows[0].issues.join(' '),/doppelte/);});
test('confirmed individual draft amounts can price an active position without a standard rate',()=>{const c=fixture();c.teams[0].slug='herren-1';c.plan=createCompensationPlan(c,c.season);c.contracts=[contract({status:'draft',snapshot:{...contract().snapshot,financialConfirmed:true,monthlyCents:35000,license:'none'}})];const r=trainerFinanceReport(c);assert.equal(r.quality.unpriced,0);assert.equal(r.totals.planned,350000);assert.equal(r.totals.contractTotal,0);});
test('explicit empty or out-of-term draft months do not silently restore ten payments',()=>{const c=fixture();c.contracts=[contract({status:'draft',snapshot:{...contract().snapshot,financialConfirmed:true,paidMonths:[]}})];assert.equal(trainerFinanceReport(c).totals.totalMax,0);c.contracts[0].snapshot.paidMonths=[7];c.contracts[0].snapshot.start='2026-09-01';assert.equal(trainerFinanceReport(c).totals.totalMax,0);});
test('open future decisions and already due decisions are separate parts of the same liability',()=>{const c=fixture();c.asOf='2026-12-01';c.contracts=[contract()];const t=trainerFinanceReport(c).totals;assert.equal(t.pendingDue,40004);assert.equal(t.pendingFuture,60006);assert.equal(t.pendingDue+t.pendingFuture,t.pending);});

function paymentFixture(choice,extra={}){
 const context=fixture();context.asOf='2026-11-26';
 const declaration={part:'waiver_november',choice,payoutCents:choice==='donate'?0:choice==='partial'?10000:40004,waivedCents:choice==='donate'?40004:choice==='partial'?30004:0,due:'2026-11-26',signedAt:'2026-11-26T12:00:00Z',...extra};
 context.contracts=[contract({declarations:choice?[declaration]:[]})];return context;
}
test('payment preparation is blocked without the mandatory declaration even after maturity',()=>{
 const context=paymentFixture();context.asOf='2026-12-01';const queue=trainerFinancePaymentQueue(trainerFinanceReport(context));
 assert.equal(queue.ready.length,0);assert.equal(queue.amount,0);assert.equal(queue.entries[0].state,'awaiting_declaration');assert.equal(queue.entries[0].payout,0);assert.equal(queue.entries[1].state,'awaiting_date');
 assert.equal(trainerFinancePaymentCsv(trainerFinanceReport(context)).split('\r\n').length,1);
});
test('full payout, partial waiver and full waiver prepare exactly the signed payout amount',()=>{
 for(const [choice,payout,donation,state] of [['payout',40004,0,'ready'],['partial',10000,30004,'ready'],['donate',0,40004,'donated']]){
  const queue=trainerFinancePaymentQueue(trainerFinanceReport(paymentFixture(choice)));
  assert.equal(queue.entries[0].state,state);assert.equal(queue.amount,payout);assert.equal(queue.entries[0].payout,payout);assert.equal(queue.entries[0].donation,donation);assert.equal(queue.ready.length,choice==='donate'?0:1);
 }
});
test('payment preparation rejects future, absent and prematurely dated signature evidence',()=>{
 for(const signedAt of [null,'bad','2026-11-25T12:00:00Z','2026-11-27T12:00:00Z']){
  const queue=trainerFinancePaymentQueue(trainerFinanceReport(paymentFixture('payout',{signedAt})));
  assert.equal(queue.ready.length,0);assert.equal(queue.entries[0].state,'awaiting_declaration');
 }
 const context=paymentFixture('payout');context.asOf='2026-11-25';assert.equal(trainerFinancePaymentQueue(trainerFinanceReport(context)).entries[0].state,'awaiting_date');
});
test('payment preparation respects Berlin signature date and a contract beginning after maturity',()=>{
 let context=paymentFixture('payout',{signedAt:'2026-11-25T23:00:00Z'});
 assert.equal(trainerFinancePaymentQueue(trainerFinanceReport(context)).ready.length,1);
 context.contracts[0].snapshot.start='2026-11-30';
 context.contracts[0].declarations[0]={...context.contracts[0].declarations[0],payoutCents:10001};
 context.asOf='2026-11-30';assert.equal(trainerFinancePaymentQueue(trainerFinanceReport(context)).ready.length,0);
 context.contracts[0].declarations[0].signedAt='2026-11-30T12:00:00Z';assert.equal(trainerFinancePaymentQueue(trainerFinanceReport(context)).amount,10001);
});
test('an unfinished or cancelled contract and invalid declarations never enter payment preparation',()=>{
 for(const status of ['issued','draft','cancelled']){const context=paymentFixture('payout');context.contracts[0].status=status;assert.equal(trainerFinancePaymentQueue(trainerFinanceReport(context)).ready.length,0);}
 for(const mutation of [d=>({...d,payoutCents:40005}),d=>({...d,choice:'donate'}),d=>({...d,due:'2026-11-25'})]){
  const context=paymentFixture('payout');context.contracts[0].declarations[0]=mutation(context.contracts[0].declarations[0]);assert.equal(trainerFinancePaymentQueue(trainerFinanceReport(context)).ready.length,0);
 }
 const context=paymentFixture('payout');context.contracts[0].declarations.push({...context.contracts[0].declarations[0]});assert.equal(trainerFinancePaymentQueue(trainerFinanceReport(context)).ready.length,0);
});
test('tax and late review flags hold signed payout requests for club review',()=>{
 for(const type of ['tax','late']){
  const context=paymentFixture('partial',type==='late'?{lateReviewRequired:true}:{});if(type==='tax')context.contracts[0].taxReviewRequired=true;
  const queue=trainerFinancePaymentQueue(trainerFinanceReport(context));assert.equal(queue.ready.length,0);assert.equal(queue.entries[0].state,'review');assert.equal(queue.entries[0].payout,10000);
 }
});
test('payment CSV includes only ready requests in the selected scope and protects spreadsheet text',()=>{
 const context=paymentFixture('partial');context.people[0].name='=unsafe';const report=trainerFinanceReport(context,{month:'2026-11'}),csv=trainerFinancePaymentCsv(report);
 assert.equal(csv.split('\r\n').length,2);assert.match(csv,/"100,00"/);assert.match(csv,/"300,04"/);assert.match(csv,/"'=unsafe"/);assert.ok(!csv.includes('maerz'));assert.ok(csv.includes(cid));
 assert.equal(trainerFinancePaymentCsv(trainerFinanceReport(context,{month:'2027-03'})).split('\r\n').length,1);
 const hidden={...report,canViewDecisions:false};assert.deepEqual(trainerFinancePaymentQueue(hidden),{entries:[],ready:[],amount:0});assert.equal(trainerFinancePaymentCsv(hidden).split('\r\n').length,1);
});

test('prepared drafts remain open and never enter the payment queue or donation totals',()=>{
 const context=paymentFixture();context.contracts[0].waiverDrafts={waiver_november:{choice:'payout',payoutCents:40004,waivedCents:0,due:'2026-11-26',plannedFor:'2026-11-26'}};
 const report=trainerFinanceReport(context);assert.equal(report.totals.payout,0);assert.equal(report.totals.donation,0);assert.equal(report.totals.pending,100010);assert.equal(trainerFinancePaymentQueue(report).ready.length,0);
});
