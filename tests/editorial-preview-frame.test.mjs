import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEditorialPreviewFrame} from '../admin-site/editorial.mjs';

function fixture() {
  const frame = new EventTarget(), messages = new EventTarget();
  frame.contentWindow = {};
  const send = (status, source = frame.contentWindow, url = frame.src) => {
    const event = new Event('message');
    Object.assign(event, {source, data: {type:'bsv-editorial-preview',status,url}});
    messages.dispatchEvent(event);
  };
  return {frame, messages, send};
}

test('a ready magazine opens while an image still delays the iframe load event', async () => {
  const {frame,messages,send}=fixture();
  const loading=loadEditorialPreviewFrame(frame,'blob:magazine',{readerReady:true,messageTarget:messages});
  assert.equal(frame.src,'blob:magazine');
  send('ready');
  await loading;
  // Late image completion cannot affect the completed preview.
  frame.dispatchEvent(new Event('load'));
  send('error');
});

test('magazines wait for their own reader and ignore stale or unrelated messages', async () => {
  const {frame,messages,send}=fixture();
  let ready=false;
  const loading=loadEditorialPreviewFrame(frame,'blob:magazine',{readerReady:true,messageTarget:messages}).then(()=>{ready=true;});
  frame.dispatchEvent(new Event('load'));
  send('ready',{});
  send('ready',frame.contentWindow,'previous-preview');
  await Promise.resolve();
  assert.equal(ready,false);
  send('ready');
  await loading;
  assert.equal(ready,true);
});

test('reader failures surface immediately and newsletters retain load-based readiness', async () => {
  const {frame,messages,send}=fixture();
  const loading=loadEditorialPreviewFrame(frame,'blob:magazine',{readerReady:true,messageTarget:messages});
  send('error');
  await assert.rejects(loading,/Heftvorschau konnte nicht aufgebaut/);
  const newsletter=loadEditorialPreviewFrame(frame,'blob:newsletter',{messageTarget:messages});
  frame.dispatchEvent(new Event('load'));
  await newsletter;
});

test('a reader that never responds still times out', async () => {
  const {frame,messages}=fixture();
  await assert.rejects(loadEditorialPreviewFrame(frame,'blob:broken',{readerReady:true,messageTarget:messages,timeoutMs:10}),/dauert zu lange/);
});
