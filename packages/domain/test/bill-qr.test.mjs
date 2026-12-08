import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveBillQr,focusBillSnapshot} from '../dist/bill-qr.js';
const base={target:{side:'Sales',orderId:'SO1'},workspace:'old',warehouseId:'W',createdAt:'2026-12-08T08:00:00Z',ownerId:1,cancelled:false,historical:false,warehouseDone:false,warehouseReady:false,deliveryRequired:true,deliveryDone:false,tasks:[],selfCollection:false,paymentBefore:false,due:100,unverified:0,collectors:[],billingDue:false,dockets:false,consignment:false};
const actor=(role,roles=[])=>({id:2,username:'staff',role,roles,warehouseIds:['W']});
const scan=(role,f={},roles=[])=>resolveBillQr({...base,...f},actor(role,roles));
test('warehouse gets focused work, a different owner or warehouse must wait',()=>{
 assert.equal(scan('Warehouse Manager').action.view,'WarehouseDispatch');
 assert.equal(scan('Warehouse Manager',{claimedBy:3}).state,'wait');
 assert.equal(scan('Warehouse Manager',{warehouseId:'OTHER'}).state,'wait');
 assert.equal(scan('Warehouse Manager',{warehouseDone:true}).state,'done');
});
test('transport waits for preparation and assigned delivery staff receive the current task',()=>{
 assert.equal(scan('Delivery Manager').state,'wait');
 assert.equal(scan('Delivery Manager',{warehouseReady:true}).action.view,'Delivery');
 assert.equal(scan('Out Delivery',{warehouseReady:true}).state,'wait');
 const tasks=[{id:'T',assignedTo:'staff',status:'Planned',cashDue:false}];
 assert.equal(scan('Out Delivery',{warehouseReady:true,tasks}).action.view,'NewAssignment');
 assert.equal(scan('Out Delivery',{warehouseReady:true,tasks:[{...tasks[0],status:'In Transit'}]}).action.view,'CurrentDelivery');
});
test('supplier pickup precedes GRC including Admin routing',()=>{
 const f={target:{side:'Purchase',orderId:'PO1'},selfCollection:true};
 assert.equal(scan('Warehouse Manager',f).state,'wait');
 assert.equal(scan('Admin',f).action.view,'Delivery');
 const receive=scan('Warehouse Manager',{...f,deliveryDone:true});assert.equal(receive.action.view,'Receipts');assert.equal(receive.action.step,'receive');
 assert.equal(receive.milestones[1].label,'Supplier pickup');
});
test('payment verification, assigned collection and mixed delivery collection roles stay distinct',()=>{
 assert.equal(scan('Accounts').state,'wait');
 assert.equal(scan('Accounts',{unverified:1}).action.view,'Payments');
 assert.equal(scan('Collection Agent',{warehouseDone:true,deliveryDone:true}).state,'wait');
 assert.equal(scan('Collection Agent',{warehouseDone:true,deliveryDone:true,collectors:['staff']}).action.view,'Payments');
 assert.equal(scan('Out Delivery',{warehouseDone:true,deliveryDone:true,collectors:['staff']},['Collection Agent']).action.view,'Payments');
 assert.equal(scan('Collection Agent',{unverified:1,collectors:['staff']}).state,'wait');
});
test('cash handover and New movement billing remain actionable after physical completion',()=>{
 const f={warehouseDone:true,deliveryDone:true,due:0,tasks:[{id:'T',assignedTo:'staff',status:'Delivered',cashDue:true}]};
 assert.equal(scan('Out Delivery',f).action.view,'CurrentDelivery');assert.equal(scan('Out Delivery',f).milestone,'Cash handover');
 assert.equal(scan('Accounts',{...f,tasks:[],workspace:'new',billingDue:true}).action.view,'Billing');
});
test('finished, cancelled, historic and read-only scans cannot mutate or reopen work',()=>{
 for(const f of [{cancelled:true},{historical:true},{warehouseDone:true,deliveryDone:true,due:0}])assert.equal(scan('Admin',f).state,'done');
 assert.equal(scan('Data Analyst').state,'wait');assert.equal(scan('Sales',{},[]).state,'wait');
 assert.equal(resolveBillQr(base,{...actor('Sales'),id:1}).state,'done');
});
test('focused bill keeps all lines and complete combined delivery route while removing unrelated money records',()=>{
 const s={purchaseOrders:[],salesOrders:[{id:'L1',cartId:'SO1'},{id:'L2',cartId:'SO1'},{id:'L3',cartId:'SO2'},{id:'L4',cartId:'SO3'}],deliveryTasks:[{id:'T',side:'Sales',linkedOrderId:'SO1',linkedOrderIds:['SO1','SO2']}],payments:[{linkedOrderId:'SO1'},{linkedOrderId:'SO2'},{linkedOrderId:'SO3'}],ledgerEntries:[],receiptChecks:[],deliveryDockets:[],deliveryConsignments:[],notes:[]};
 const f=focusBillSnapshot(s,base.target);assert.deepEqual(f.salesOrders.map(o=>o.id),['L1','L2','L3']);assert.equal(f.payments.length,2);assert.equal(focusBillSnapshot(s,base.target,false).payments.length,1);assert.equal(f.deliveryTasks[0].linkedOrderIds.length,2);assert.equal(s.salesOrders.length,4);
});

test('supplier handover and a completed stop do not send staff back into completed transport',()=>{const f={target:{side:'Purchase',orderId:'PO1'},deliveryDone:true,tasks:[{id:'T',assignedTo:'staff',status:'Handed Over',cashDue:false}]};assert.equal(scan('In Delivery',f).state,'done');assert.equal(scan('Warehouse Manager',f).action.view,'Receipts');assert.equal(scan('Out Delivery',{...f,target:base.target,warehouseDone:true,due:100}).state,'done');});

test('scan prefers pending work in the current module without granting an unowned capability',()=>{
 const multi=actor('Warehouse Manager',['Accounts']);assert.equal(resolveBillQr({...base,unverified:1},multi,'Payments').action.view,'Payments');assert.equal(resolveBillQr({...base,unverified:1},multi,'WarehouseDispatch').action.view,'WarehouseDispatch');assert.equal(resolveBillQr({...base,unverified:1},actor('Sales'),'Payments').state,'wait');assert.equal(resolveBillQr({...base,unverified:1},actor('Admin'),'Payments').action.view,'Payments');
});

test('warehouse scan waits between completed packing and the assigned agent pickup, then opens handover',()=>{
 assert.equal(scan('Warehouse Manager',{warehouseReady:true,dockets:true}).state,'wait');assert.equal(scan('Warehouse Manager',{warehouseReady:true,dockets:true}).milestone,'Delivery planning / assignment');const task={id:'T',assignedTo:'staff',status:'Planned',cashDue:false};assert.equal(scan('Warehouse Manager',{warehouseReady:true,dockets:true,tasks:[task]}).state,'wait');assert.equal(scan('Warehouse Manager',{warehouseReady:true,dockets:true,tasks:[{...task,status:'Picked'}]}).action.view,'WarehouseDispatch');assert.equal(scan('Admin',{warehouseReady:true,dockets:true}).action.view,'Delivery');
});
