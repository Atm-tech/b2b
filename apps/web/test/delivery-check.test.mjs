import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {createElement as h,act} from 'react';
import {unlink} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';

test('driver checks missing pieces, edits, then confirms the net amount with proof',async()=>{
 const dom=new JSDOM('<main></main>');
 const out=fileURLToPath(new URL(`.delivery-check-${process.pid}.mjs`,import.meta.url));
 let root;
 try{
  globalThis.window=dom.window;
  globalThis.document=dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  await build({entryPoints:[fileURLToPath(new URL('../src/features/operations/DeliveryCheck.tsx',import.meta.url))],bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',outfile:out});
  const {DeliveryCheck}=await import(pathToFileURL(out));
  root=(await import('react-dom/client')).createRoot(document.querySelector('main'));
  const state={variants:[{id:'A',name:'Test product',mrp:100}],movements:[{kind:'Dispatch',variantId:'A',orderId:'O',reference:'D/O',quantity:-4,rate:80,id:'M'}]};
  const calls=[];
  await act(async()=>root.render(h(DeliveryCheck,{taskId:'D',orderId:'O',state,due:320,customer:'Test customer',upload:async()=>({fileName:'proof.jpg'}),confirm:async body=>calls.push(body)})));
  const click=label=>act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith(label)).click());
  assert.match(document.body.textContent,/320.00/);
  const step=()=>document.querySelector('[aria-current=step]').textContent;
  assert.match(step(),/Items/);
  await click('Short');await click('Undo');
  assert.equal(document.querySelector('input[type=number]'),null);
  await click('Short');await click('+');await click('+');
  assert.match(document.body.textContent,/1 delivered.*240.00.*80.00/);
  await click('Confirm quantities');
  assert.match(step(),/Photo/);
  assert.equal(document.querySelector('.delivery-line'),null);
  await click('Edit quantities');
  assert.equal(document.querySelector('input[type=number]').value,'3');
  await click('Confirm quantities');
  await click('Save');
  assert.equal(calls.length,0);
  const input=document.querySelector('input[type=file]');
  Object.defineProperty(input,'files',{value:[new window.File(['image'],'photo.jpg')]});
  await act(async()=>input.dispatchEvent(new window.Event('change',{bubbles:true})));
  await click('Save');
  assert.deepEqual(calls,[{taskId:'D',orderId:'O',items:[{movementId:'M',dispatched:4,short:3}],collect:80,proof:'proof.jpg'}]);
 }finally{
  if(root)await act(async()=>root.unmount());
  await unlink(out).catch(()=>{});
  dom.window.close();
  delete globalThis.window;delete globalThis.document;delete globalThis.IS_REACT_ACT_ENVIRONMENT;
 }
});
