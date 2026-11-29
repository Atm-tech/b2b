import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement as h} from 'react';
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
function compile(file,replacements={}){
 let code=ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 for(const [key,value]of Object.entries({react:import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),...replacements}))for(const quote of ['"',"'"])code=code.replaceAll(`from ${quote}${key}${quote}`,`from "${value}"`);
 return url(code);
}
test('Create DCO lists SO/customer, selects every ready line together and excludes already bundled work',async()=>{
 const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','HTMLElement','Node'])globalThis[key]=dom.window[key];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const {ReadyDocketPicker}=await import(compile('../src/features/operations/ReadyDocketPicker.tsx',{'../../components/PaginatedList':compile('../src/components/PaginatedList.tsx')}));
 const {createRoot}=await import('react-dom/client'),root=createRoot(document.getElementById('root'));let selection=[];
 const orders=[{id:'L1',cartId:'SO-ONE',shopName:'Ready customer'},{id:'L2',cartId:'SO-ONE'},{id:'L3',cartId:'SO-BUNDLED'},{id:'L4',cartId:'SO-TWO',shopName:'Another customer'}];
 const dockets=[{id:'D1',salesOrderId:'L1',status:'Ready',weightKg:2},{id:'D2',salesOrderId:'L2',status:'Ready',weightKg:3},{id:'D3',salesOrderId:'L3',status:'Ready',consignmentId:'EXISTING-DCO',weightKg:1},{id:'D4',salesOrderId:'L4',status:'Ready',weightKg:1}];
 const render=()=>root.render(h(ReadyDocketPicker,{dockets,orders,selectedIds:selection,disabled:false,onChange:ids=>selection=ids}));
 try{
  await act(async()=>render());assert.match(document.body.textContent,/SO-ONE/);assert.match(document.body.textContent,/Ready customer/);assert.ok(!document.body.textContent.includes('SO-BUNDLED'));assert.equal(document.querySelectorAll('input[type=checkbox]').length,2);
  await act(async()=>document.querySelector('input[type=checkbox]').click());assert.deepEqual(selection,['D1','D2']);await act(async()=>render());
  await act(async()=>document.querySelector('input[type=checkbox]').click());assert.deepEqual(selection,[]);
  const search=document.querySelector('input[type=search]');await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(search,'Another customer');search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  assert.equal(document.querySelectorAll('input[type=checkbox]').length,1);assert.match(document.body.textContent,/SO-TWO/);assert.ok(!document.body.textContent.includes('SO-ONE'));
 }finally{await act(async()=>root.unmount());dom.window.close();}
});
