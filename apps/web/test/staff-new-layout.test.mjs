import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {writeFile,unlink} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {JSDOM} from 'jsdom';
import {createElement,act,useState} from 'react';

 test('staff New workspace reuses Old role menus, sales home and navigation with New data',async()=>{
 const output=fileURLToPath(new URL(`.staff-ui-${process.pid}.mjs`,import.meta.url));
 const rootDir=fileURLToPath(new URL('../../../',import.meta.url));
 const result=await build({stdin:{contents:"export {api,getVisibleViewsForMode,preferredSimpleMode} from './apps/web/src/app/shared'; export {productionDemand,productionAttention} from './apps/web/src/features/stock-v2/production'; export {stockNavigation} from './apps/web/src/features/stock-v2/navigation'; export {StockV2Workspace} from './apps/web/src/features/stock-v2/StockV2Workspace'; export {freshEditor} from './apps/web/src/features/stock-v2/types'; export {emptyGenesisB2bSnapshot} from '@aapoorti-b2b/domain';",resolveDir:rootDir,loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl'},write:false,plugins:[{name:'css',setup(b){b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));}}]});
 await writeFile(output,result.outputFiles[0].contents);
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
 const names=['window','document','HTMLElement','HTMLInputElement','Event','localStorage'];
 const saved=Object.fromEntries(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 for(const k of names)Object.defineProperty(globalThis,k,{configurable:true,value:dom.window[k]});
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let root;
 try{
  const m=await import(pathToFileURL(output).href);
  const salesViews=['Overview','SalesAnalytics','SalesStatus','StockApprovals','Parties','Sales','SalesOrders','SalesReturns','Stock','Notes'];
  const userFor=(username,role='Sales')=>({id:7,username,fullName:username.toUpperCase(),role,roles:[role],warehouseIds:[],active:true,mobileNumber:'',createdAt:''});
  const demandState={stockRequests:[{status:'Approved',requestedTotal:12,variantId:'v',createdBy:7,cartId:'C'},{status:'Pending',requestedTotal:5,variantId:'v'}],stock:[{variantId:'v',onHand:10,reserved:0}],orders:[],ledger:[],bills:[],movements:[],payments:[]};
  assert.deepEqual(m.productionDemand(demandState).map(r=>r.shortage),[2]);
  assert.equal(m.productionAttention(demandState,userFor('sm'),['Stock Approvals'])[0].count,1);
  assert.equal(m.productionAttention(demandState,userFor('p','Purchaser'),['Demand'])[0].count,1);
  assert.deepEqual(m.productionAttention(demandState,userFor('wh','Warehouse Manager'),['Receipts','Dispatch']),[]);
  const rider={...userFor('ravi','Out Delivery'),roles:['Out Delivery','Collection Agent']};
  const delivery={...demandState,deliveryTasks:['Planned','Picked','Handed Over','Delivered'].map(status=>({side:'Sales',assignedTo:'RAVI',status})),
    orders:['ravi','someone','ravi'].map((collectorUsername,id)=>({id,side:'Sales',collectorUsername,details:{cashTiming:'Later'},lines:[]})),
    payments:[{orderId:2,status:'Submitted'}],ledger:[0,1,2].map(orderId=>({orderId,due:50})),
    returnHandovers:[{ownerId:7,status:'Approved'},{ownerId:7,status:'Received'}]};
  delivery.deliveryTasks.push({side:'Sales',assignedTo:'someone',status:'Planned'},{side:'Purchase',assignedTo:'ravi',status:'Picked'});
  const counts=m.productionAttention(delivery,rider,['NewAssignment','CurrentDelivery','Payments','Returns']);
  assert.deepEqual(Object.fromEntries(counts.map(i=>[i.module,i.count])),{NewAssignment:1,CurrentDelivery:2,Payments:1,Returns:1});
  demandState.stockRequests[0].status='Used';demandState.stock[0].reserved=12;
  assert.deepEqual(m.productionDemand(demandState).map(r=>r.shortage),[2]);
  demandState.stock[0].onHand=12;assert.deepEqual(m.productionDemand(demandState),[]);
  for(const username of ['sachin','amar','ashish','gaurav']){
   const user=userFor(username),views=m.getVisibleViewsForMode(user,m.preferredSimpleMode(user)),nav=m.stockNavigation(user,views);
   assert.deepEqual(nav.entries.map(e=>e.view),salesViews,username+' matches Old sales menu');
   assert.deepEqual(nav.dock,['Overview','Sales','SalesOrders','Returns']);
   assert.ok(!nav.entries.some(e=>['Catalog','Purchases','Billing','Reports'].includes(e.module)));
  }
  for(const [role,dock]of [['Warehouse Manager',['Overview','Receipts','Dispatch','Stock','Returns']],['Purchaser',['Overview','Demand','Purchases','PurchaseOrders']],['In Delivery',['Overview','CurrentDelivery','NewAssignment']],['Out Delivery',['Overview','CurrentDelivery','NewAssignment','Payments','Returns']]]){
   const user=userFor('staff',role);
   assert.deepEqual(m.stockNavigation(user,m.getVisibleViewsForMode(user,m.preferredSimpleMode(user))).dock,dock);
  }
  const user=userFor('sachin'),shared=m.emptyGenesisB2bSnapshot();shared.users=[user];shared.warehouses=[{id:'W',name:'Warehouse',city:'',address:'',type:'Warehouse',createdAt:''}];
  const state={variants:[{id:'V',barcode:'123',name:'New stock article',mrp:100,purchaseRate:50,sellingRate:80}],stock:[{variantId:'V',onHand:10,available:10,reserved:0}],orders:[{id:'NEW-SO',side:'Sales',party:'New customer',createdBy:7,createdAt:new Date().toISOString(),details:{},lines:[{id:'NEW-LINE',variantId:'V',quantity:2,rate:80,gstRate:0,fulfilled:0,cancelled:0}]}],movements:[],bills:[],payments:[],ledger:[],stockRequests:[],shortages:[],audit:[]};
  const calls=[];
  m.api.defaults.adapter=async config=>{calls.push(config.url);return {data:config.url==='/stock-v2/warehouses'?[{id:'W',name:'Warehouse'}]:{state,revision:0},status:200,statusText:'OK',headers:{},config};};
  const {createRoot}=await import('react-dom/client');root=createRoot(document.getElementById('root'));
  function Harness(){const [editor,setEditor]=useState(m.freshEditor());return createElement(m.StockV2Workspace,{user,token:'test',warehouse:'W',setWarehouse:()=>{},editor,setEditor,busyChanged:()=>{},sharedSnapshot:shared});}
  await act(async()=>{root.render(createElement(Harness));await new Promise(r=>setTimeout(r,30));});
  assert.ok(document.body.textContent.includes('My sales analytics'));
  assert.ok(document.body.textContent.includes('My orders'));
  assert.ok(document.body.textContent.includes('NEW-SO'));
  assert.ok(!document.body.textContent.includes('Stock summary'));
  assert.ok(!document.body.textContent.includes('Unable to load analytics'));
  const cards=[...document.querySelectorAll('.feature-catalogue-card')];
  assert.ok(cards.some(n=>n.textContent.includes('My analytics')));
  assert.equal(cards.length,salesViews.length-1);
  assert.equal(document.querySelectorAll('.v2-dock button').length,4);
  assert.equal(document.querySelector('.v2-dock .pending-count-badge')?.textContent,'1');
  assert.equal(document.querySelectorAll('.v2-dock .pending-count-badge').length,1);
  assert.ok(!calls.includes('/sales-controls/analytics'),'home analytics uses New-version transport');
  await act(async()=>{cards.find(n=>n.textContent.includes('My analytics')).click();await new Promise(r=>setTimeout(r,20));});
  assert.equal(document.querySelector('.app-topbar-copy strong').textContent,'Analytics');
  assert.ok(document.body.textContent.includes('My sales analytics'));
 }finally{
  if(root)await act(async()=>root.unmount());dom.window.close();
  for(const k of names){if(saved[k])Object.defineProperty(globalThis,k,saved[k]);else delete globalThis[k];}
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;await unlink(output);
 }
});
