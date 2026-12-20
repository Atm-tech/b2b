import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
import {writeFile,unlink} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';

test('Dispatch keeps picked SOs together across number search and repeated QR scans',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const keys=['window','document','localStorage','HTMLElement','HTMLInputElement','Event'];
 for(const k of keys)globalThis[k]=dom.window[k];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const out=fileURLToPath(new URL('.dispatch-bundle-'+process.pid+'.mjs',import.meta.url));
 let root;
 try{
  const bundle=await build({entryPoints:[fileURLToPath(new URL('../src/features/stock-v2/DispatchBundles.tsx',import.meta.url))],bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl','.css':'empty'},write:false});
  await writeFile(out,bundle.outputFiles[0].contents);
  const {DispatchBundles}=await import(pathToFileURL(out).href);
  const {createRoot}=await import('react-dom/client');
  root=createRoot(document.getElementById('root'));
  const orders=[1,2].map(i=>({id:'SO2-test'+i,orderNumber:'SO-00'+i+'-20DEC-26-27',party:'Shop '+i,side:'Sales',lines:[{id:'L'+i,quantity:6,cancelled:0,fulfilled:0}]}));
  const state={orders,dockets:[1,2].map(i=>({id:'D'+i,status:'Ready',salesOrderId:'L'+i}))};
  const calls=[];
  const props={user:{id:1,role:'Warehouse Manager',roles:[]},snapshot:{users:[]},warehouse:'W',state,mutate:async(a,b)=>{calls.push([a,b]);return {state:{consignments:[{id:'DCO2-new'}]}}}};
  await act(async()=>root.render(h(DispatchBundles,props)));
  const submit=async value=>{
   const input=document.querySelector('input');
   await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}))});
   await act(async()=>input.form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  };
  await submit('SO-001');
  await submit('AAPOORTI|Sales|SO2-test2');
  await submit('https://example.org/?qrSide=Sales&qrOrder=SO2-test2');
  assert.match(document.body.textContent,/already selected/);
  await submit('AAPOORTI|Purchase|SO2-test2');
  assert.match(document.body.textContent,/valid SO/);
  assert.match(document.body.textContent,/2 SOs/);
  assert.equal(document.querySelector('select'),null);
  assert.equal(calls.length,0);
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Create bundle').click());
  assert.deepEqual(calls,[['consignment',{warehouseId:'W',docketIds:['D1','D2']}]]);
  const id='DCO2-new';
  state.consignments=[{id,status:'Ready',assignedTo:'rahul'}];
  state.dockets.forEach(d=>d.consignmentId=id);
  props.snapshot.users=[{id:2,username:'rahul',role:'Out Delivery',roles:['Out Delivery','Collection Agent'],active:true}];
  props.snapshot.counterparties=[];
  await act(async()=>root.render(h(DispatchBundles,props)));
  const select=document.querySelector('select');
  assert.equal(select.value,'');
  await act(async()=>{select.value='rahul';select.dispatchEvent(new Event('change',{bubbles:true}))});
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Tag Wishmaster').click());
  assert.equal(calls[1][0],'bundle-tag');
  assert.equal(calls[1][1].assignedTo,'rahul');
  state.deliveryTasks=[{id,consignmentId:id,assignedTo:'rahul',status:'Planned'}];
  await act(async()=>root.render(h(DispatchBundles,props)));
  const handover=[...document.querySelectorAll('button')].find(b=>b.textContent==='Confirm handover');
  assert.equal(handover.disabled,true);
  await act(async()=>document.querySelector('input[type=checkbox]').click());
  await act(async()=>handover.click());
  assert.deepEqual(calls[2],['bundle-handover',{consignmentId:id,assignedTo:'rahul'}]);
 }finally{
  if(root)await act(async()=>root.unmount());
  dom.window.close();await unlink(out).catch(()=>{});
  for(const k of keys)delete globalThis[k];
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
 }
});
