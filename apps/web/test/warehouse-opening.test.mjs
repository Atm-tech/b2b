import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {JSDOM} from 'jsdom';import {createElement as h,act,useState} from 'react';import {writeFile,unlink} from 'node:fs/promises';import {fileURLToPath,pathToFileURL} from 'node:url';
test('normal warehouse navigation starts at the top, filters stay closed, and a refresh preserves position',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'}),names=['window','document','HTMLElement','HTMLInputElement','Event','localStorage','sessionStorage','CustomEvent','Element','navigator'];const saved=Object.fromEntries(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));for(const k of names)Object.defineProperty(globalThis,k,{configurable:true,value:dom.window[k]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const output=fileURLToPath(new URL(`.warehouse-entry-${process.pid}.mjs`,import.meta.url));let root;
 try{const bundle=await build({stdin:{contents:"export {api} from './apps/web/src/app/shared';export {StockV2Workspace} from './apps/web/src/features/stock-v2/StockV2Workspace';export {emptyGenesisB2bSnapshot} from '@aapoorti-b2b/domain';",resolveDir:fileURLToPath(new URL('../../../',import.meta.url)),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl'},write:false,plugins:[{name:'css',setup(b){b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));}}]});await writeFile(output,bundle.outputFiles[0].contents);const m=await import(pathToFileURL(output).href),user={id:7,username:'warehouse',fullName:'Warehouse',role:'Warehouse Manager',roles:['Warehouse Manager'],warehouseIds:['W'],active:true};
 const focus={target:{side:'Sales',orderId:'SO2-Q'},state:'action',workspace:'new',warehouseId:'W',message:'Record actual dispatch',milestone:'Actual dispatch',milestones:[],action:{view:'WarehouseDispatch',step:'physical'}};const state={stockRequests:[],variants:[{id:'V',name:'Article',barcode:'123',mrp:10,purchaseRate:5,sellingRate:8}],stock:[{variantId:'V',onHand:10,available:8,reserved:2}],orders:[{id:'SO2-Q',side:'Sales',party:'Customer',createdBy:1,createdAt:'2026-12-08T08:00:00Z',lines:[{id:'L',variantId:'V',quantity:2,fulfilled:0,cancelled:0,rate:8,gstRate:0}]}],movements:[],bills:[],payments:[],ledger:[],audit:[],workClaims:[{id:'CLAIM',orderId:'SO2-Q',actorId:7}]};const calls=[];m.api.defaults.adapter=async config=>{calls.push({method:config.method,url:config.url});return {data:config.url==='/stock-v2/warehouses'?[{id:'W',name:'Warehouse'}]:config.url==='/bill-qr'?focus:{state,revision:1},status:200,statusText:'OK',headers:{},config};};let editor;

 state.orders.push({...state.orders[0],id:'PO2-abc',orderNumber:'PO-009',party:'Supplier One',side:'Purchase',details:{deliveryMode:'Delivery'},lines:[{...state.orders[0].lines[0],id:'PL'}]});
 let navigate;
 const snapshot=m.emptyGenesisB2bSnapshot();
 function Desk(){
   const [model,setEditor]=useState({module:'Receipts',action:'',values:{},lines:[],selected:[],importName:''});
   navigate=module=>setEditor(e=>({...e,module}));
   return h(m.StockV2Workspace,{user,token:'token',warehouse:'W',setWarehouse:()=>{},editor:model,setEditor,busyChanged:()=>{},sharedSnapshot:snapshot});
 }
 const {createRoot}=await import('react-dom/client');
 root=createRoot(document.getElementById('root'));
 document.documentElement.scrollTop=500;
 await act(async()=>root.render(h(Desk)));
 assert.equal(document.documentElement.scrollTop,0);
 assert.ok(document.querySelector('.receipt-tabs'));
 assert.equal(document.querySelector('.receipt-search details').open,false);
 assert.equal(document.querySelector('.job-work-page-root'),null);
 assert.match(document.body.textContent,/Supplier One/);
 document.documentElement.scrollTop=400;
 await act(async()=>navigate('Receipts'));
 assert.equal(document.documentElement.scrollTop,400);
 await act(async()=>navigate('Dispatch'));
 assert.equal(document.documentElement.scrollTop,0);
 assert.ok(document.querySelector('.dispatch-tabs'));
 assert.equal(document.querySelector('.picking-game'),null);
 assert.equal(calls.some(c=>c.url.endsWith('/work-claim')),false);

 }finally{if(root)await act(async()=>root.unmount());await unlink(output).catch(()=>{});delete globalThis.IS_REACT_ACT_ENVIRONMENT;for(const k of names){if(saved[k])Object.defineProperty(globalThis,k,saved[k]);else delete globalThis[k];}dom.window.close();}
});
