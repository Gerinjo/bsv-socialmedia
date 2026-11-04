import test from 'node:test';
import assert from 'node:assert/strict';
import {COMPENSATION_RATES,compensationAge,createCompensationPlan,validateCompensationPlan,compensationReport,compensationInvestmentBreakdown,compensationCsv,compensationKey,compensationCurrentSeason,compensationSeasonChoices} from '../src/trainer-compensation.mjs';
import {handleTrainerCompensation} from '../supabase/functions/_shared/trainer-compensation.mjs';
import {SUITE_AREAS,SUITE_ROLE_SEEDS,suiteNavigationAreas} from '../src/suite-access.mjs';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('season selection follows Berlin July rollover and retains every saved historical season',()=>{
 assert.equal(compensationCurrentSeason(new Date('2026-06-30T21:59:59Z')),'2025/2026');assert.equal(compensationCurrentSeason(new Date('2026-06-30T22:00:00Z')),'2026/2027');
 const choices=compensationSeasonChoices(['2015/2016','2024/2025','2026/2028','<script>'],'2026/2027',new Date('2026-11-04T12:00:00Z'));
 assert.ok(choices.includes('2015/2016'));assert.ok(choices.includes('2027/2028'));assert.ok(!choices.includes('2026/2028'));assert.ok(!choices.includes('<script>'));assert.deepEqual(choices,[...choices].sort().reverse());
});
const roster={teams:[{id:id(1),slug:'u13-d1-junioren',name:'BSV D1',active:false},{id:id(2),slug:'frauen-2',name:'SG Frauen 2',active:false}],people:[{id:id(10),name:'Anna Trainer',active:true},{id:id(11),name:'Bea Co',active:true},{id:id(12),name:'Clara',active:true}],assignments:[{teamId:id(1),personId:id(10),slot:'trainer'},{teamId:id(1),personId:id(11),slot:'co1'},{teamId:id(2),personId:id(12),slot:'trainer'}]};
test('photo rates, age classes, ten payments and inactive senior teams are included',()=>{
 assert.deepEqual(Object.values(COMPENSATION_RATES).map(r=>[r.base,r.licensed,r.co]),[[3000,5000,0],[5000,7500,0],[5000,7500,0],[7000,10500,3500],[9000,13500,4500],[10000,15000,5000],[10000,15000,5000]]);
 assert.equal(compensationAge({slug:'u19-junioren'}),'a');assert.equal(compensationAge({slug:'u17-juniorinnen'}),'b');assert.equal(compensationAge({slug:'u15-c1-junioren'}),'c');assert.equal(compensationAge({slug:'u7-bambinis'}),'bambini');
 const p=createCompensationPlan(roster);assert.equal(p.teams[id(2)].payments,10);assert.equal(p.teams[id(2)].included,true);assert.equal(p.teams[id(2)].share,null);assert.equal(p.teams[id(1)].share,100);assert.equal(validateCompensationPlan(p).season,'2026/2027');
});
test('forecast uses a license range, reports missing active rates and SG shares, then exact monthly-cent-rounded shares',()=>{
 const p=createCompensationPlan(roster);let report=compensationReport(roster,p);assert.equal(report.totals.seasonMin,105000);assert.equal(report.totals.seasonMax,140000);assert.equal(report.totals.uncertain,1);assert.equal(report.totals.incomplete,1);
 p.assignments[compensationKey(roster.assignments[0])]={license:'valid',monthly:null,payments:null};p.teams[id(2)].head=100000;p.teams[id(2)].share=33.33;report=compensationReport(roster,p);
 assert.equal(report.totals.seasonMin,473300);assert.equal(report.totals.seasonMax,473300);assert.equal(report.totals.incomplete,0);assert.equal(report.totals.positions,3);
 p.teams[id(1)].share=33.33;p.assignments[compensationKey(roster.assignments[0])]={license:'none',monthly:7000,payments:7};const r=compensationReport(roster,p).teams[0].rows[0];assert.equal(r.monthlyMin,2333);assert.equal(r.seasonMin,16331);
});
test('vacancies are explicit reserves, inactive people and excluded teams do not inflate the budget',()=>{
 const p=createCompensationPlan(roster);p.teams[id(2)].head=100000;p.teams[id(2)].co=50000;p.teams[id(2)].share=50;p.teams[id(2)].reserveVacancies=true;
 const report=compensationReport(roster,p);assert.equal(report.teams[1].rows.find(r=>r.vacant).seasonMax,250000);
 p.teams[id(2)].included=false;const passive={...roster,people:roster.people.map(p=>({...p,active:false}))};assert.equal(compensationReport(passive,p).totals.seasonMax,0);
});
test('senior license columns preserve legacy rates and calculate distinct rates, open amounts and overrides',()=>{
 const legacy=createCompensationPlan(roster);legacy.teams[id(2)].head=20000;legacy.teams[id(2)].share=50;
 const p=validateCompensationPlan(legacy),key=compensationKey(roster.assignments[2]);
 assert.equal(p.teams[id(2)].licensed,20000);assert.equal(compensationReport(roster,p).teams[1].rows[0].uncertain,false);
 p.teams[id(2)].licensed=30000;
 const row=()=>compensationReport(roster,p).teams[1].rows.find(r=>r.key===key);
 assert.equal(row().rateMin,20000);assert.equal(row().rateMax,30000);assert.equal(row().seasonMin,100000);assert.equal(row().seasonMax,150000);assert.equal(row().uncertain,true);
 p.assignments[key]={license:'valid',monthly:null,payments:null};assert.equal(row().rateMin,30000);assert.equal(row().rateMax,30000);
 p.assignments[key].license='none';assert.equal(row().rateMin,20000);assert.equal(row().rateMax,20000);
 p.assignments[key].license='unknown';p.teams[id(2)].licensed=null;assert.ok(row().issues.includes('Monatsbetrag fehlt'));assert.equal(row().rateMax,null);
 p.assignments[key].monthly=25000;assert.equal(row().rateMin,25000);assert.equal(row().rateMax,25000);assert.deepEqual(row().issues,[]);
 p.teams[id(2)].licensed=0;assert.throws(()=>validateCompensationPlan(p),/Lizenz/);
 p.teams[id(2)].head=0;assert.equal(validateCompensationPlan(p).teams[id(2)].licensed,0);
 for(const invalid of [-1,100.5,NaN,10000001]){p.teams[id(2)].licensed=invalid;assert.throws(()=>validateCompensationPlan(p));}
});
test('API round-trips independent senior license rates without dropping existing season fields',async()=>{
 const p=createCompensationPlan(roster);p.teams[id(2)].head=20000;p.teams[id(2)].licensed=30000;p.teams[id(2)].co=10000;
 let stored;const db={rpc:async(_name,{payload})=>{if(payload.action==='save'){stored=structuredClone(payload.plan);return {data:{ok:true,version:1}};}return {data:{...roster,version:1,plan:structuredClone(stored)}};}};
 await handleTrainerCompensation(db,'admin',{action:'salary_save',season:p.season,version:0,plan:p});
 const loaded=await handleTrainerCompensation(db,'admin',{action:'salary_list',season:p.season});
 assert.equal(loaded.plan.teams[id(2)].head,20000);assert.equal(loaded.plan.teams[id(2)].licensed,30000);assert.equal(loaded.plan.teams[id(2)].co,10000);assert.deepEqual(loaded.plan.youthRates,p.youthRates);
});
test('invalid money, payment counts, fractional cents, dates, percentages and injected roles are rejected',()=>{
 for(const edit of [p=>p.youthRates.d.base=-1,p=>p.youthRates.d.base=70.5,p=>p.teams[id(1)].share=101,p=>p.teams[id(1)].payments=13,p=>p.season='2026/2028',p=>p.youthRates.d.licensed=500,p=>p.assignments['<script>']={license:'valid',monthly:0,payments:1}]){const p=createCompensationPlan(roster);edit(p);assert.throws(()=>validateCompensationPlan(p));}
});
test('only the dedicated right opens compensation; employee grants alone do not include salaries',()=>{
 assert.ok(SUITE_AREAS.includes('trainer_compensation'));assert.ok(suiteNavigationAreas(['trainer_compensation']).includes('trainer_compensation'));
 for(const role of SUITE_ROLE_SEEDS.filter(r=>r.key!=='admin'))assert.ok(!role.access_areas.includes('trainer_compensation'));
});
test('API keeps financial permission errors and conflicts, validates before writing, and seeds current roster defaults',async()=>{
 const calls=[];const db={rpc:async(name,{actor,payload})=>{calls.push(payload);if(actor==='denied')return {data:{error:'Keine Berechtigung',status:403}};return {data:payload.action==='list'?{...roster,version:0,plan:null}:{error:'Konflikt',status:409}};}};
 await assert.rejects(()=>handleTrainerCompensation(db,'denied',{action:'salary_list',season:'2026/2027'}),e=>e.status===403);
 const data=await handleTrainerCompensation(db,'admin',{action:'salary_list',season:'2026/2027'});assert.equal(data.plan.teams[id(2)].payments,10);
 await assert.rejects(()=>handleTrainerCompensation(db,'admin',{action:'salary_save',season:'2026/2027',version:0,plan:data.plan}),e=>e.status===409);
 const count=calls.length;await assert.rejects(()=>handleTrainerCompensation(db,'admin',{action:'salary_save',season:'2026/2027',version:-1,plan:data.plan}));assert.equal(calls.length,count);
});
test('CSV includes open fields and neutralizes spreadsheet formulas in names',()=>{
 const data={...roster,people:roster.people.map(p=>({...p,name:'=1+1'}))};const csv=compensationCsv(compensationReport(data,createCompensationPlan(data)));assert.match(csv,/"'=1\+1"/);assert.match(csv,/BSV Saison max EUR/);assert.match(csv,/Monatsbetrag fehlt/);assert.ok(csv.startsWith('\ufeff'));
});
test('investment pies group boys across D teams, separate girls, and use actual seasonal BSV costs',()=>{
 const data={...roster,teams:[...roster.teams,{id:id(3),slug:'u13-d2-junioren',name:'D2'},{id:id(4),slug:'u13-juniorinnen',name:'D-Mädchen'}],assignments:[...roster.assignments,{teamId:id(3),personId:id(10),slot:'trainer'},{teamId:id(4),personId:id(12),slot:'trainer'}]};
 const plan=createCompensationPlan(data);
 plan.assignments[compensationKey(data.assignments[0])]={license:'none',monthly:null,payments:null};
 plan.teams[id(3)].share=50;plan.teams[id(3)].payments=8;
 plan.teams[id(4)].share=25;plan.assignments[compensationKey(data.assignments[4])]={license:'valid',monthly:null,payments:null};
 plan.teams[id(2)].head=100000;plan.teams[id(2)].share=33.33;
 const pies=compensationInvestmentBreakdown(compensationReport(data,plan));
 assert.equal(pies.senior.length,1);assert.equal(pies.senior[0].label,'Frauen 2');assert.equal(pies.senior[0].amount,333300);
 assert.deepEqual(pies.youth.map(x=>[x.label,x.minimum,x.amount,x.positions,x.uncertain,x.incomplete]),[['D · Junioren',133000,147000,3,1,0],['D · Juniorinnen',26250,26250,1,0,0]]);
 plan.teams[id(3)].included=false;assert.equal(compensationInvestmentBreakdown(compensationReport(data,plan)).youth[0].amount,105000);
 plan.teams[id(4)].share=null;const girls=compensationInvestmentBreakdown(compensationReport(data,plan)).youth[1];assert.equal(girls.amount,0);assert.equal(girls.incomplete,1);
 assert.deepEqual(compensationInvestmentBreakdown({teams:[]}),{senior:[],youth:[]});
});
test('investment pies include only enabled reserves and retain partial known costs without inventing zero prices',()=>{
 const p=createCompensationPlan(roster);p.teams[id(2)].head=20000;p.teams[id(2)].licensed=null;p.teams[id(2)].share=50;
 let senior=compensationInvestmentBreakdown(compensationReport(roster,p)).senior[0];assert.equal(senior.amount,100000);assert.equal(senior.incomplete,1);assert.equal(senior.positions,1);
 p.teams[id(2)].co=9000;p.teams[id(2)].reserveVacancies=true;senior=compensationInvestmentBreakdown(compensationReport(roster,p)).senior[0];assert.equal(senior.amount,145000);assert.equal(senior.positions,2);
 p.assignments[compensationKey(roster.assignments[2])]={license:'valid',monthly:0,payments:null};senior=compensationInvestmentBreakdown(compensationReport(roster,p)).senior[0];assert.equal(senior.amount,45000);assert.equal(senior.incomplete,0);
 p.teams[id(2)].payments=null;senior=compensationInvestmentBreakdown(compensationReport(roster,p)).senior[0];assert.equal(senior.amount,0);assert.equal(senior.incomplete,2);
});

test('saved season rates and individual overrides survive switching and new-team defaults without leaking into new seasons',async()=>{
 const old=createCompensationPlan(roster,'2025/2026');old.youthRates.d={base:6000,licensed:9000,co:3000};old.teams[id(2)]={...old.teams[id(2)],head:20000,co:9000,payments:8,share:50};old.teams[id(99)]={...old.teams[id(2)],head:12345};old.assignments[compensationKey(roster.assignments[0])]={license:'valid',monthly:9900,payments:7};
 const current=createCompensationPlan(roster,'2026/2027');current.teams[id(2)].head=30000;
 const oldSnapshot=structuredClone(old),stored=new Map([['2025/2026',old],['2026/2027',current]]),added={id:id(3),slug:'herren-1',name:'Herren 1'},updatedRoster={...roster,teams:[...roster.teams,added]};
 const db={rpc:async(_name,{payload})=>({data:{...updatedRoster,plan:stored.get(payload.season)||null,version:stored.has(payload.season)?4:0,seasons:[...stored.keys()],savedAt:stored.has(payload.season)?'2026-11-03T14:10:00Z':null}})};
 const previous=await handleTrainerCompensation(db,'admin',{action:'salary_list',season:'2025/2026'});
 assert.deepEqual(previous.plan.youthRates.d,{base:6000,licensed:9000,co:3000});assert.equal(previous.plan.teams[id(2)].head,20000);assert.equal(previous.plan.teams[id(2)].share,50);assert.equal(previous.plan.teams[id(2)].payments,8);assert.equal(previous.plan.teams[id(99)].head,12345);assert.equal(previous.plan.assignments[compensationKey(roster.assignments[0])].monthly,9900);assert.equal(previous.plan.teams[id(3)].head,null);assert.equal(previous.savedAt,'2026-11-03T14:10:00Z');assert.deepEqual(previous.seasons,['2025/2026','2026/2027']);
 const next=await handleTrainerCompensation(db,'admin',{action:'salary_list',season:'2026/2027'});assert.equal(next.plan.teams[id(2)].head,30000);
 const fresh=await handleTrainerCompensation(db,'admin',{action:'salary_list',season:'2027/2028'});assert.equal(fresh.version,0);assert.equal(fresh.savedAt,null);assert.equal(fresh.plan.teams[id(2)].head,null);assert.equal(fresh.plan.youthRates.d.base,7000);assert.deepEqual(stored.get('2025/2026'),oldSnapshot);
});
