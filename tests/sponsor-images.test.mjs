import assert from 'node:assert/strict';
import test from 'node:test';
import {smoothSponsorPixels,sponsorImageAssets,persistSponsorImage} from '../src/sponsor-images.mjs';
import {createSponsorEditState,sponsorEditIsDirty} from '../src/sponsor-editor.mjs';

test('smoothing retains resolution and solid colours without mutating the source',async()=>{
  const data=new Uint8ClampedArray(Array.from({length:20},()=>[220,40,90,255]).flat()),before=data.slice();
  const result=await smoothSponsorPixels({data,width:5,height:4});
  assert.equal(result.width,5);assert.equal(result.height,4);assert.deepEqual(result.data,data);assert.deepEqual(data,before);
});

test('diagonal edges receive antialiasing while transparent edges retain their colour',async()=>{
  const data=new Uint8ClampedArray(Array.from({length:25},(_,i)=>i%5>=Math.floor(i/5)?[255,50,25,255]:[0,0,0,0]).flat());
  const result=await smoothSponsorPixels({data,width:5,height:5});
  assert.ok(result.data.some((value,i)=>i%4===3&&value>0&&value<255));
  for(let i=0;i<result.data.length;i+=4)if(result.data[i+3])assert.deepEqual(Array.from(result.data.slice(i,i+3)),[255,50,25]);
});

test('large images yield during processing and malformed dimensions are rejected',async()=>{
  let yields=0;await smoothSponsorPixels({width:1,height:130,data:new Uint8ClampedArray(520)},async()=>{yields++;});
  assert.equal(yields,3);await assert.rejects(smoothSponsorPixels({width:2,height:3,data:new Uint8ClampedArray(4)}),/Ungültige/);
});

test('image assets prefer full original files and retain saved magazine previews',()=>{
  const state=createSponsorEditState({id:'a',logo_original_url:'original.svg',logo_transparent_url:'small.png',magazine_ad_original_url:'full.jpg',magazine_ad_url:'ad.png'});
  assert.equal(sponsorImageAssets(state).find(a=>a.key==='original').url,'original.svg');
  assert.equal(sponsorImageAssets(state).find(a=>a.key==='magazineOriginal').url,'full.jpg');
  state.magazine.variants={originalDataUrl:'saved-original',imageDataUrl:'saved-ad'};
  assert.equal(sponsorImageAssets(state).find(a=>a.key==='magazine').url,'saved-ad');
  state.magazine.discard=true;assert.ok(sponsorImageAssets(state).filter(a=>a.channel==='magazine').every(a=>!a.url));
});

test('dialog saves only its own image, retaining unrelated unsaved edits and requiring approval',async()=>{
  const state=createSponsorEditState({id:'a',name:'Partner',logo_status:'approved',magazine_ad_status:'approved'});
  state.values.name='Noch nicht gespeichert';state.magazine.prepared={imageDataUrl:'pending-ad'};
  const prepared={originalDataUrl:'full-original',transparentDataUrl:'smoothed-logo',whiteDataUrl:'white'};
  const calls=[];await persistSponsorImage(state,'digital',prepared,async(method,body)=>{calls.push(body);return {sponsor:{logo_original_path:'new/original.png'}};});
  assert.deepEqual(calls,[{action:'save_sponsor_logo',sponsorId:'a',...prepared}]);
  assert.equal(state.sponsor.logo_status,'needs_review');assert.equal(state.sponsor.magazine_ad_status,'approved');
  assert.equal(state.values.name,'Noch nicht gespeichert');assert.equal(state.magazine.prepared.imageDataUrl,'pending-ad');
  assert.equal(Boolean(sponsorEditIsDirty(state)),true);assert.equal(state.digital.prepared,null);
  assert.equal(sponsorImageAssets(state)[0].url,'full-original');
});

test('failed dialog save leaves the previous asset and pending uploads intact',async()=>{
  const state=createSponsorEditState({id:'a',logo_original_url:'before.png',logo_status:'approved'});
  state.digital.prepared={originalDataUrl:'pending.png'};
  const before=structuredClone(state);
  await assert.rejects(persistSponsorImage(state,'digital',{originalDataUrl:'smoothed.png'},async()=>{throw new Error('Offline');}),/Offline/);
  assert.deepEqual(state,before);
});
