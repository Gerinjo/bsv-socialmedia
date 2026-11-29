import test from 'node:test';
import assert from 'node:assert/strict';
import {installReaderSwipes} from '../src/stadium-magazine/swipe-navigation.mjs';

function fixture({navigate}={}) {
  const surface=new EventTarget(),root=new EventTarget(),turns=[];
  root.ownerDocument=surface;
  let blocked=false;
  const dispose=installReaderSwipes(root,{navigate:navigate||((direction)=>turns.push(direction)),blocked:()=>blocked});
  const target={closest:selector=>selector.includes('#cover')?{}:null};
  const emit=(type,x,y,options={})=>{
    const {pointerId=1,pointerType='touch',isPrimary=true,time=100,target:node=target,detail=1}=options;
    const event=new Event(type,{cancelable:true});
    for(const [key,value]of Object.entries({clientX:x,clientY:y,pointerId,pointerType,isPrimary,timeStamp:time,target:node,detail}))Object.defineProperty(event,key,{value});
    surface.dispatchEvent(event);
    if(type==='pointerdown')root.dispatchEvent(event);
    return event;
  };
  const swipe=(from,to,options={})=>{
    emit('pointerdown',from,100,options);
    emit('pointermove',to,105,{...options,time:200});
    emit('pointerup',to,105,{...options,time:300});
  };
  return {emit,swipe,turns,dispose,setBlocked:value=>blocked=value};
}

test('a deliberate touch swipe turns exactly one page in the expected direction',()=>{
  const {swipe,turns}=fixture();
  swipe(300,100);swipe(100,300);
  assert.deepEqual(turns,['next','previous']);
  swipe(300,100,{pointerType:'mouse'});
  assert.equal(turns.length,2);
});

test('vertical scrolling, ambiguous diagonals, taps and long presses do not turn pages',()=>{
  const {emit,turns}=fixture();
  emit('pointerdown',300,100);emit('pointermove',295,160);emit('pointerup',100,160,{time:300});
  emit('pointerdown',300,100);emit('pointerup',230,160,{time:300});
  emit('pointerdown',300,100);emit('pointerup',270,105,{time:300});
  emit('pointerdown',300,100);emit('pointerup',100,105,{time:1500});
  assert.deepEqual(turns,[]);
});

test('pinching and cancelled gestures never navigate, even when the second finger lands outside the sheet',()=>{
  const {emit,turns}=fixture();
  emit('pointerdown',300,100);
  emit('pointerdown',200,100,{pointerId:2,isPrimary:false,target:{closest:()=>null}});
  emit('pointerup',100,100,{time:300});
  emit('pointerdown',300,100);emit('pointercancel',250,100);emit('pointerup',100,100,{time:300});
  assert.deepEqual(turns,[]);
});

test('open dialogs, text selection, form controls and starts outside a sheet are excluded',()=>{
  const {swipe,emit,setBlocked,turns}=fixture();
  setBlocked(true);swipe(300,100);setBlocked(false);
  emit('pointerdown',300,100);setBlocked(true);emit('pointerup',100,100,{time:300});setBlocked(false);
  swipe(300,100,{target:{closest:()=>({})}});
  swipe(300,100,{target:{closest:()=>null}});
  assert.deepEqual(turns,[]);
});

test('a swipe suppresses its generated link click while normal taps and keyboard activation still work',()=>{
  const {emit,swipe}=fixture();
  emit('pointerdown',200,100);emit('pointerup',200,100,{time:300});
  assert.equal(emit('click',200,100,{time:301}).defaultPrevented,false);
  swipe(300,100);
  assert.equal(emit('click',100,105,{time:301}).defaultPrevented,true);
  swipe(300,100);
  assert.equal(emit('click',100,105,{time:301,detail:0}).defaultPrevented,false);
  emit('pointerdown',200,100,{time:302});emit('pointerup',200,100,{time:350});
  assert.equal(emit('click',200,100,{time:351}).defaultPrevented,false);
});

test('page boundaries do not consume taps and teardown removes all gesture listeners',()=>{
  const edge=fixture({navigate:()=>false});
  edge.swipe(100,300);
  assert.equal(edge.emit('click',300,105,{time:301}).defaultPrevented,false);
  const f=fixture();f.dispose();f.swipe(300,100);
  assert.deepEqual(f.turns,[]);
});
