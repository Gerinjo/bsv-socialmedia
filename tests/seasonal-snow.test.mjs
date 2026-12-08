import test from 'node:test';
import assert from 'node:assert/strict';
import {createSeasonalSnow} from '../src/seasonal-snow.mjs';

function snowFixture(){
 const motion=new EventTarget();motion.matches=false;
 const doc=new EventTarget();doc.hidden=false;
 let observerDisconnected=false;
 doc.defaultView={matchMedia:()=>motion,ResizeObserver:class{observe(){}disconnect(){observerDisconnected=true;}}};
 doc.createDocumentFragment=()=>({children:[],append(child){this.children.push(child);}});
 doc.createElement=()=>({style:{}});
 const properties={};
 const target={ownerDocument:doc,clientHeight:420,childElementCount:0,hidden:false,classList:{add(){}},setAttribute(name,value){this[name]=value;},style:{setProperty(name,value){properties[name]=value;}},append(fragment){this.childElementCount+=fragment.children.length;},replaceChildren(){this.childElementCount=0;}};
 return {target,doc,motion,properties,disconnected:()=>observerDisconnected};
}

test('winter and Christmas snow stop on theme changes, reduced motion, backgrounding and teardown',()=>{
 const {target,doc,motion,properties,disconnected}=snowFixture(),snow=createSeasonalSnow(target);
 assert.equal(target.hidden,true);assert.equal(target['aria-hidden'],'true');
 for(const theme of ['winter','christmas']){
  snow.setTheme(theme);assert.equal(target.hidden,false);assert.equal(target.childElementCount,28);assert.equal(properties['--snow-distance'],'460px');
  snow.setTheme(theme);assert.equal(target.childElementCount,28);
  motion.matches=true;motion.dispatchEvent(new Event('change'));assert.equal(target.hidden,true);assert.equal(target.childElementCount,0);
  motion.matches=false;motion.dispatchEvent(new Event('change'));assert.equal(target.childElementCount,28);
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(target.hidden,true);assert.equal(target.childElementCount,0);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(target.childElementCount,28);
 }
 snow.setTheme('football');assert.equal(target.hidden,true);assert.equal(target.childElementCount,0);
 snow.setTheme('winter');snow.destroy();assert.equal(disconnected(),true);assert.equal(target.hidden,true);assert.equal(target.childElementCount,0);
 motion.dispatchEvent(new Event('change'));doc.dispatchEvent(new Event('visibilitychange'));assert.equal(target.childElementCount,0);
});
