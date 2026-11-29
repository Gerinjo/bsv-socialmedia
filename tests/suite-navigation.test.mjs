import test from 'node:test';
import assert from 'node:assert/strict';
import {SUITE_ROUTES,readSuiteRoute,resolveSuiteRoute,suiteRouteUrl,isSuiteRoutePath,createSuiteNavigation} from '../src/suite-navigation.mjs';

test('every sidebar section and tab round-trips through its own URL',()=>{
  assert.equal(new Set(SUITE_ROUTES.map(route=>route.path)).size,SUITE_ROUTES.length);
  for(const route of SUITE_ROUTES){
    assert.deepEqual(readSuiteRoute(route.path+'/'),route);
    assert.deepEqual(resolveSuiteRoute(route.area,route),route);
    assert.equal(suiteRouteUrl(route,'https://suite.bsvnordstern.de/').pathname,route.path);
    assert.equal(isSuiteRoutePath(route.path),true);
  }
});

test('legacy links, aliases and editorial issue plans restore without sharing public reader routes',()=>{
  assert.equal(readSuiteRoute('/?area=editorial').area,'stadium');
  assert.equal(readSuiteRoute('/?area=sponsoring&section=assignments').path,'/sponsoring/zuweisungen');
  assert.equal(resolveSuiteRoute('trainer_contracts').path,'/trainervertraege');
  assert.equal(resolveSuiteRoute('trainer_management',{employeeGroup:'teams'}).path,'/mannschaften');
  const issueId='bd85dfe7-c81d-4234-9951-ed16dad074ef';
  for(const area of ['stadium','newsletter']){
    const route=resolveSuiteRoute(area,{issueId});
    assert.deepEqual(readSuiteRoute(suiteRouteUrl(route,'https://suite.bsvnordstern.de/')),route);
  }
  for(const path of ['/stadionheft/'+issueId,'/newsletter/'+issueId,'/newsletter/abmelden','/schiedsrichter','/unknown','/redaktion/stadionheft/../../x'])assert.equal(isSuiteRoutePath(path),false);
  assert.equal(resolveSuiteRoute('stadium',{issueId:'../../x'}).issueId,undefined);
});

test('navigation keeps unrelated query parameters and fragments but removes legacy routing fields',()=>{
  const url=suiteRouteUrl(resolveSuiteRoute('social_media',{tab:'stories'}),'https://suite.bsvnordstern.de/?previewUser=admin&area=social_media&tab=posts&source=bookmark#top');
  assert.equal(url.pathname,'/social-media/stories');
  assert.equal(url.search,'?previewUser=admin&source=bookmark');
  assert.equal(url.hash,'#top');
});

function browser(url='https://suite.bsvnordstern.de/'){
  const win=new EventTarget(),entries=[{url,state:{unrelated:'keep'}}];let cursor=0;
  win.location={href:url};
  win.history={get state(){return entries[cursor].state;},get length(){return entries.length;},
    replaceState(state,_,next){entries[cursor]={url:String(next),state};win.location.href=String(next);},
    pushState(state,_,next){entries.splice(cursor+1);entries.push({url:String(next),state});cursor++;win.location.href=String(next);},
    go(delta){const next=cursor+delta;if(next<0||next>=entries.length)return;cursor=next;win.location.href=entries[cursor].url;const event=new Event('popstate');event.state=entries[cursor].state;queueMicrotask(()=>win.dispatchEvent(event));},
  };
  return win;
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('Back/Forward and reload retain the selected page without duplicate entries',async()=>{
  const win=browser(),restored=[];
  const nav=createSuiteNavigation({window:win,restore:route=>{restored.push(route.path);return route;}});
  nav.navigate(resolveSuiteRoute('welcome'),{replace:true});
  nav.navigate(resolveSuiteRoute('sponsoring'));
  nav.navigate(resolveSuiteRoute('sponsoring',{adminSection:'assignments'}));
  nav.navigate(resolveSuiteRoute('sponsoring',{adminSection:'assignments'}));
  assert.equal(win.history.length,3);
  assert.equal(win.history.state.unrelated,'keep');
  win.history.go(-1);await settle();assert.equal(new URL(win.location.href).pathname,'/sponsoring');
  win.history.go(1);await settle();assert.equal(new URL(win.location.href).pathname,'/sponsoring/zuweisungen');
  nav.destroy();
  const reload=createSuiteNavigation({window:win,restore:route=>route});
  assert.equal(readSuiteRoute(win.location.href).adminSection,'assignments');
  assert.equal(win.history.length,3);reload.destroy();
  assert.deepEqual(restored,['/sponsoring','/sponsoring/zuweisungen']);
});

test('a cancelled unsaved-edit guard restores the URL and preserves the history stack',async()=>{
  const win=browser();let allow=false;
  const nav=createSuiteNavigation({window:win,restore:route=>allow?route:false});
  nav.navigate(resolveSuiteRoute('welcome'),{replace:true});nav.navigate(resolveSuiteRoute('trainer_compensation'));
  win.history.go(-1);await settle();
  assert.equal(new URL(win.location.href).pathname,'/gehaltskonzept');
  assert.equal(win.history.length,2);
  allow=true;win.history.go(-1);await settle();assert.equal(new URL(win.location.href).pathname,'/start');
  win.history.go(1);await settle();assert.equal(new URL(win.location.href).pathname,'/gehaltskonzept');nav.destroy();
});

test('access fallback replaces an inaccessible history destination instead of creating another stop',async()=>{
  const win=browser();
  const nav=createSuiteNavigation({window:win,restore:()=>resolveSuiteRoute('welcome')});
  nav.navigate(resolveSuiteRoute('sponsoring'),{replace:true});nav.navigate(resolveSuiteRoute('resources'));
  win.history.go(-1);await settle();assert.equal(new URL(win.location.href).pathname,'/start');assert.equal(win.history.length,2);nav.destroy();
});
