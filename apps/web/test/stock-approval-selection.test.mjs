import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {writeFile,unlink} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';

test('SM selects named requests across pages and loader waits for the last action',async()=>{
 const file=fileURLToPath(new URL('.approval-ui-'+process.pid+'.mjs',import.meta.url));
 const bundle=await build({stdin:{contents:"export {StockApprovals} from './apps/web/src/features/stock-v2/StockApprovals';export {trackAction} from './apps/web/src/app/pending';export {ActionLoader} from './apps/web/src/components/ActionLoader';",resolveDir:fileURLToPath(new URL('../../../',import.meta.url)),loader:'tsx'},platform:'node',packages:'external',format:'esm',bundle:true,jsx:'automatic',loader:{'.svg':'dataurl'},write:false});
 await writeFile(file,bundle.outputFiles[0].contents);
 const dom=new JSDOM('<main></main>');
 globalThis.window=dom.window;globalThis.document=window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const {createRoot}=await import('react-dom/client');
 const root=createRoot(document.querySelector('main'));
 try{
  const {StockApprovals,trackAction,ActionLoader}=await import(pathToFileURL(file).href);
  const rows=Array.from({length:12},(_,i)=>({id:'R'+i,status:'Pending',createdBy:99999,salesmanName:'Salesman '+i,variantId:'V',shortageQuantity:4,requestedTotal:7,availableAtRequest:3}));
  const decisions=[];
  const render=manager=>act(async()=>root.render(h('div',null,h(StockApprovals,{rows,manager,busy:false,article:()=>'Tea',decide:async(...args)=>decisions.push(args)}),h(ActionLoader))));
  await render(true);
  const click=node=>act(async()=>node.click());
  const button=label=>[...document.querySelectorAll('button')].find(b=>b.textContent===label);
  assert.match(document.body.textContent,/Salesman 0/);
  assert.doesNotMatch(document.body.textContent,/99999/);
  await click(document.querySelector('.approval-row input'));
  await click(button('Next'));
  await click(document.querySelector('.approval-row input'));
  await click(button('Approve selected (2)'));
  assert.deepEqual(decisions[0][0],['R0','R10']);
  await click(document.querySelector('.approval-row input'));
  await click(button('Approve selected (1)'));
  assert.deepEqual(decisions[1][0],['R10']);
  await render(false);
  assert.equal(document.querySelector('input[type=checkbox]'),null);
  let finish,fail,a,b;
  await act(async()=>{
   a=trackAction(()=>new Promise(resolve=>{finish=resolve;}));
   b=trackAction(()=>new Promise((_,reject)=>{fail=reject;})).catch(()=>{});
  });
  assert.ok(document.querySelector('.action-loader'));
  await act(async()=>{finish();await a;});
  assert.ok(document.querySelector('.action-loader'));
  await act(async()=>{fail(Error('offline'));await b;});
  assert.equal(document.querySelector('.action-loader'),null);
 }finally{
  await act(async()=>root.unmount());dom.window.close();delete globalThis.window;delete globalThis.document;delete globalThis.IS_REACT_ACT_ENVIRONMENT;await unlink(file);
 }
});
