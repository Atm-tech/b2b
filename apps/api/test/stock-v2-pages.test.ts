import test from 'node:test';
import assert from 'node:assert/strict';
import {applyStockV2,emptyStockV2,stockOnHand,reservedStock,orderLedger,type StockV2} from '../src/stock-v2.js';
import {applyStockV2Page,returnable} from '../src/stock-v2-pages.js';
const seller:any={id:7,username:'sachin',fullName:'SACHIN SAHU',role:'Sales',roles:['Sales']};
const sm:any={id:8,username:'sm',fullName:'SM',role:'Sales',roles:['Sales']};
const warehouse:any={id:9,username:'pradeep',fullName:'PRADEEP MEENA',role:'Warehouse Manager',roles:['Warehouse Manager']};
function fixture(){let s=applyStockV2(emptyStockV2(),'variant',{barcode:'001',mrp:100,name:'Article',purchaseRate:60,sellingRate:80},1);s=applyStockV2(s,'opening',{basis:'Physical',cutoff:'2026-12-08',lines:[{variantId:s.variants[0].id,quantity:100}]},1);return s;}
function booked(){let s=fixture();s=applyStockV2Page(s,'order',{side:'Sales',party:'Customer',details:{partyId:'P',billingType:'B2B',paymentMode:'Cash',deliveryMode:'Delivery',note:'Original note'},lines:[{variantId:s.variants[0].id,quantity:10,rate:80,gstRate:18,details:{rate:'90',cdTodRate:'78.2',cdAmount:'59',todAmount:'59',taxMode:'Exclusive'}}],advancePayment:{amount:100,mode:'Cash',referenceNumber:'ADV-1',proofName:'cash.jpg'}},seller);return s;}
function dispatched(){let s=booked(),o=s.orders[0];s=applyStockV2(s,'dispatch',{orderId:o.id,reference:'D1',lines:[{lineId:o.lines[0].id,quantity:7}]},warehouse.id);s=applyStockV2(s,'bill',{orderId:o.id,reference:'B1',movementIds:s.movements.filter(m=>m.kind==='Dispatch').map(m=>m.id)},1);return s;}
test('shared SO fields and advance commit atomically without deducting opening stock',()=>{const s=booked(),o=s.orders[0];assert.equal(o.details?.partyId,'P');assert.equal(o.details?.billingType,'B2B');assert.equal(o.lines[0].details?.rate,'90');assert.equal(s.payments[0].status,'Submitted');assert.equal(s.payments[0].details?.proofName,'cash.jpg');assert.equal(stockOnHand(s,s.variants[0].id),100);assert.equal(reservedStock(s,s.variants[0].id),10);assert.equal(orderLedger(s,o).paid,0);const before=fixture();assert.throws(()=>applyStockV2Page(before,'order',{side:'Sales',party:'X',lines:[{variantId:before.variants[0].id,quantity:1,rate:10}],advancePayment:{amount:-1}},seller));assert.equal(before.orders.length,0);});
test('return requests and SM approval hold quantities; only inspected warehouse receipt creates stock and credit',()=>{let s=dispatched();const o=s.orders[0],m=s.movements.find(m=>m.kind==='Dispatch')!;const request={linkedOrderId:o.id,category:'Damage',note:'Broken packs',lines:[{linkedOrderLineId:o.lines[0].id,quantity:4}]};s=applyStockV2Page(s,'return-request',request,seller);const id=s.returnHandovers![0].id;assert.equal(returnable(s,m.id),3);assert.equal(stockOnHand(s,s.variants[0].id),93);assert.equal(orderLedger(s,o).credits,0);assert.throws(()=>applyStockV2Page(s,'return-request',request,seller),/exceeds/);s=applyStockV2Page(s,'return-decision',{returnId:id,decision:'Approved'},sm);assert.equal(stockOnHand(s,s.variants[0].id),93);assert.throws(()=>applyStockV2Page(s,'return-receive',{returnId:id,inspected:false,lines:[]},warehouse),/Confirm/);assert.throws(()=>applyStockV2Page(s,'return-receive',{returnId:id,inspected:true,lines:[{linkedOrderLineId:o.lines[0].id,quantity:3}]},warehouse),/match/);s=applyStockV2Page(s,'return-receive',{returnId:id,inspected:true,lines:[{linkedOrderLineId:o.lines[0].id,quantity:4}]},warehouse);assert.equal(s.returnHandovers![0].status,'Received');assert.equal(stockOnHand(s,s.variants[0].id),93,'Damage is physically recorded but blocked from available stock');assert.equal(s.movements.at(-1)!.condition,'Damage');assert.equal(orderLedger(s,o).credits,377.6);assert.throws(()=>applyStockV2Page(s,'return-receive',{returnId:id,inspected:true,lines:[{linkedOrderLineId:o.lines[0].id,quantity:4}]},warehouse),/approved/);});
test('normal returns restore stock once; mismatch blocks receipt until SM rejects and a corrected request is submitted',()=>{let s=dispatched();const o=s.orders[0];s=applyStockV2Page(s,'return-request',{linkedOrderId:o.id,category:'Normal',lines:[{linkedOrderLineId:o.lines[0].id,quantity:2}]},seller);let id=s.returnHandovers![0].id;s=applyStockV2Page(s,'return-decision',{returnId:id,decision:'Approved'},sm);s=applyStockV2Page(s,'return-discrepancy',{returnId:id,note:'One pack missing'},warehouse);assert.equal(stockOnHand(s,s.variants[0].id),93);assert.equal(orderLedger(s,o).credits,0);assert.throws(()=>applyStockV2Page(s,'return-decision',{returnId:id,decision:'Approved'},sm),/Refresh/);s=applyStockV2Page(s,'return-decision',{returnId:id,decision:'Rejected',note:'Resubmit the actual count'},sm);s=applyStockV2Page(s,'return-request',{linkedOrderId:o.id,category:'Normal',lines:[{linkedOrderLineId:o.lines[0].id,quantity:1}]},seller);id=s.returnHandovers!.at(-1)!.id;s=applyStockV2Page(s,'return-decision',{returnId:id,decision:'Approved'},sm);s=applyStockV2Page(s,'return-receive',{returnId:id,inspected:true,lines:[{linkedOrderLineId:o.lines[0].id,quantity:1}]},warehouse);assert.equal(stockOnHand(s,s.variants[0].id),94);assert.equal(orderLedger(s,o).credits,94.4);});
test('SO amendment keeps its reference and owner and cannot amend an order after physical movement',()=>{let s=booked();const o=s.orders[0],id=o.id;s=applyStockV2Page(s,'order-update',{orderId:id,paymentMode:'UPI',note:'Updated',lines:[{id:o.lines[0].id,variantId:o.lines[0].variantId,quantity:5,rate:75,gstRate:18}]},seller);assert.equal(s.orders[0].id,id);assert.equal(s.orders[0].createdBy,seller.id);assert.equal(s.orders[0].lines[0].id,o.lines[0].id);assert.equal(reservedStock(s,s.variants[0].id),5);assert.equal(s.orders[0].details?.paymentMode,'UPI');s=applyStockV2(s,'dispatch',{orderId:id,reference:'D',lines:[{lineId:o.lines[0].id,quantity:1}]},warehouse.id);assert.throws(()=>applyStockV2Page(s,'order-update',{orderId:id,lines:[]},seller),/already moved/);});
test('PO booking, ready dockets and delivery assignment do not create physical stock',()=>{let s=booked(),o=s.orders[0];s=applyStockV2Page(s,'docket-create',{orderIds:[o.id],warehouseId:'W'},warehouse);assert.equal(stockOnHand(s,s.variants[0].id),100);assert.equal(s.dockets!.length,1);s=applyStockV2Page(s,'delivery-task',{side:'Sales',linkedOrderIds:[o.id],mode:'Delivery',assignedTo:'ravi',from:'Warehouse',to:'Customer'},warehouse);assert.equal(s.deliveryTasks![0].assignedTo,'ravi');assert.equal(stockOnHand(s,s.variants[0].id),100);s=applyStockV2Page(s,'delivery-update',{taskId:s.deliveryTasks![0].id,status:'Delivered'},warehouse);assert.equal(stockOnHand(s,s.variants[0].id),100,'Delivery status cannot masquerade as physical dispatch');});

test('DCO handover fences stale status and updates the chosen agent without posting stock from a status change',()=>{let s=booked();const o=s.orders[0];s=applyStockV2Page(s,'delivery-task',{side:'Sales',linkedOrderIds:[o.id],assignedTo:'ravi'},warehouse);const id=s.deliveryTasks![0].id;assert.throws(()=>applyStockV2Page(s,'delivery-update',{taskId:id,expectedStatus:'Picked',status:'Handed Over',assignedTo:'shubham'},warehouse),/status changed/);assert.throws(()=>applyStockV2Page(s,'delivery-update',{taskId:id,expectedStatus:'Planned',status:'Handed Over',assignedTo:'shubham'},warehouse),/actual dispatch/);s=applyStockV2(s,'dispatch',{orderId:o.id,reference:'HANDOVER-DISPATCH',lines:[{lineId:o.lines[0].id,quantity:10}]},warehouse.id);const n=applyStockV2Page(s,'delivery-update',{taskId:id,expectedStatus:'Planned',status:'Handed Over',assignedTo:'shubham'},warehouse);assert.equal(n.deliveryTasks![0].assignedTo,'shubham');assert.equal(stockOnHand(n,n.variants[0].id),90);assert.equal(s.deliveryTasks![0].status,'Planned');});

test('self collection keeps booking assignment and SM can retag without changing delivery, payment or stock',()=>{
 const initial=fixture();
 const s=applyStockV2Page(initial,'order',{side:'Sales',party:'Customer',collectorUsername:'ravi',details:{paymentMode:'Cash',cashTiming:'At Delivery',deliveryMode:'Self Collection'},lines:[{variantId:initial.variants[0].id,quantity:2,rate:80,gstRate:0}]},seller);
 const change={orderId:s.orders[0].id,collectorUsername:'rahul'};
 assert.equal(s.orders[0].collectorUsername,'ravi');
 assert.throws(()=>applyStockV2Page(s,'collector',change,seller),/SM/);
 assert.throws(()=>applyStockV2Page(s,'collector',{...change,collectorUsername:' '},sm),/collector/);
 const result=applyStockV2Page(s,'collector',change,sm);
 assert.deepEqual(result,{...s,orders:[{...s.orders[0],collectorUsername:'rahul'}],audit:result.audit});
 assert.equal(result.audit.at(-1)?.actor,sm.id);
});


test('add whole SOs before and after tagging, keeping one trip and allowing the same agent on a separate bundle',()=>{
 let s=booked();
 const warehouseId='W';
 for(const party of ['Second','Third','Fourth','Fifth']){
  s=applyStockV2Page(s,'order',{side:'Sales',party,details:{deliveryMode:'Delivery',cashTiming:'At Delivery'},lines:[{variantId:s.variants[0].id,quantity:2,rate:80,gstRate:0}]},seller);
 }
 const orderIds=s.orders.map(o=>o.id);
 s=applyStockV2Page(s,'docket-create',{orderIds,warehouseId},warehouse);
 const ids=s.dockets!.map((d,i)=>{d.weightKg=i+1;return d.id;});
 const create=(i:number)=>applyStockV2Page(s,'consignment',{warehouseId,docketIds:[ids[i]]},warehouse);
 s=create(0);
 const consignmentId=s.consignments![0].id;
 const action={warehouseId,consignmentId,assignedTo:'rahul'};
 const add=(i:number)=>applyStockV2Page(s,'bundle-add',{warehouseId,consignmentId,docketIds:[ids[i]]},warehouse);
 s=add(1);
 assert.equal(s.consignments![0].totalWeightKg,3);
 assert.equal(s.deliveryTasks?.length||0,0);
 assert.throws(()=>add(1),/once/);
 s=applyStockV2Page(s,'bundle-tag',action,warehouse);
 const before=s.deliveryTasks![0];
 s=create(3);
 s=applyStockV2Page(s,'bundle-tag',{...action,consignmentId:s.consignments![1].id},warehouse);
 assert.throws(()=>add(3),/bundled/);
 s=add(2);
 assert.equal(s.deliveryTasks!.length,2);
 assert.equal(s.consignments![0].totalWeightKg,6);
 const task=s.deliveryTasks![0];
 assert.deepEqual(task.linkedOrderIds,orderIds.slice(0,3));
 assert.deepEqual(task.routeStops.slice(0,2),before.routeStops);
 assert.equal(task.routeStops[2].amountToPay,160);
 assert.equal(s.orders[2].collectorUsername,'rahul');
 assert.equal(stockOnHand(s,s.variants[0].id),100);
 assert.throws(()=>applyStockV2Page(s,'delivery-update',{taskId:task.id,status:'Picked',routeStops:before.routeStops},warehouse),/changed/);
 s=applyStockV2Page(s,'delivery-update',{taskId:task.id,status:'Picked'},warehouse);
 assert.throws(()=>add(4),/picked up/);
 s=applyStockV2Page(s,'bundle-handover',action,warehouse);
 assert.equal(stockOnHand(s,s.variants[0].id),86);
 assert.throws(()=>add(4),/before pickup/);
 assert.equal(s.deliveryTasks![1].status,'Planned');
});

test('picked SOs form one unassigned bundle, then a single Wishmaster trip and atomic handover',()=>{
 let s=booked();
 s=applyStockV2Page(s,'order',{side:'Sales',party:'Second',collectorUsername:'premature',details:{deliveryMode:'Delivery',paymentMode:'Cash',cashTiming:'At Delivery'},lines:[{variantId:s.variants[0].id,quantity:5,rate:80,gstRate:0}]},seller);
 assert.equal(s.orders[1].collectorUsername,undefined);
 const orderIds=s.orders.map(o=>o.id),warehouseId='W';
 s=applyStockV2Page(s,'docket-create',{orderIds,warehouseId},warehouse);
 const docketIds=s.dockets!.map(d=>d.id);
 assert.throws(()=>applyStockV2Page(s,'consignment',{warehouseId,docketIds:[...docketIds,docketIds[0]]},warehouse),/once/);
 s=applyStockV2Page(s,'consignment',{warehouseId,docketIds,assignedTo:'premature'},warehouse);
 assert.equal(s.consignments![0].assignedTo,'');assert.equal(s.deliveryTasks?.length||0,0);
 assert.throws(()=>applyStockV2Page(s,'consignment',{warehouseId,docketIds},warehouse),/bundled/);
 const action={warehouseId,consignmentId:s.consignments![0].id,assignedTo:'rahul'};
 assert.throws(()=>applyStockV2Page(s,'bundle-handover',action,warehouse),/assignment/);
 s=applyStockV2Page(s,'bundle-tag',action,warehouse);
 assert.equal(s.deliveryTasks!.length,1);
 const trip=s.deliveryTasks![0];
 assert.deepEqual(trip.linkedOrderIds,orderIds);assert.equal(trip.status,'Planned');
 assert.throws(()=>applyStockV2Page(s,'dispatch',{orderId:orderIds[0]},warehouse),/whole bundle/);
 assert.throws(()=>applyStockV2Page(s,'delivery-update',{taskId:trip.id,status:'Delivered'},warehouse),/handover/);
 assert.equal(trip.assignedTo,'rahul');assert.equal(trip.routeStops[1].amountToPay,400);
 assert.ok(s.orders.every(o=>o.collectorUsername==='rahul'));
 assert.throws(()=>applyStockV2Page(s,'bundle-tag',action,warehouse),/assignment/);
 assert.equal(stockOnHand(s,s.variants[0].id),100);
 const low=structuredClone(s);low.movements[0].quantity=12;
 assert.throws(()=>applyStockV2Page(low,'bundle-handover',action,warehouse),/Insufficient/);
 assert.equal(low.orders[0].lines[0].fulfilled,0);
 s=applyStockV2Page(s,'delivery-update',{taskId:trip.id,status:'Picked'},warehouse);
 s=applyStockV2Page(s,'bundle-handover',action,warehouse);
 assert.equal(stockOnHand(s,s.variants[0].id),85);
 assert.equal(s.deliveryTasks![0].status,'Handed Over');
 assert.ok(s.deliveryTasks![0].routeStops.every(t=>t.warehouseReached));
 assert.throws(()=>applyStockV2Page(s,'bundle-handover',action,warehouse));
 s=applyStockV2Page(s,'delivery-update',{taskId:trip.id,status:'Delivered'},warehouse);
 assert.equal(s.consignments![0].status,'Delivered');
});

const accounts:any={id:1,username:'accounts',fullName:'Accounts',role:'Accounts',roles:['Accounts']};
function collectionFixture(){
 const s=dispatched();
 return applyStockV2Page(s,'payment-review',{paymentId:s.payments[0].id,status:'Verified',reviewNote:'Advance verified'},accounts);
}
function receipt(s:StockV2,reason:string,amount=300,quantity=1,status='Verified'){
 const o=s.orders[0];
 return applyStockV2Page(s,'payment',{orderId:o.id,kind:'Payment',amount,reference:'CASH-'+s.payments.length,status,
  collection:{reason,items:[{linkedOrderLineId:o.lines[0].id,quantity}]}},status==='Submitted'?seller:accounts);
}
test('part receipts keep remaining due, require a reason, and never change stock',()=>{
 const s=collectionFixture(),o=s.orders[0];
 assert.throws(()=>receipt(s,''),/why less/);
 assert.throws(()=>receipt(s,'Other'),/Explain/);
 assert.throws(()=>receipt(s,'Part payment',600),/outstanding/);
 const part=receipt(s,'Part payment');
 assert.deepEqual(orderLedger(part,o),{billed:660.8,paid:400,due:260.8,advance:0,credits:0});
 const paid=receipt(part,'',260.8);
 assert.equal(orderLedger(paid,o).due,0);
 assert.deepEqual(paid.movements,s.movements);
});
test('4 dispatched at 80, 3 short and 80 received before billing settles once after approval',()=>{
 const start=fixture();let s=applyStockV2Page(start,'order',{side:'Sales',party:'Test',details:{cashTiming:'At Delivery',deliveryMode:'Delivery'},lines:[{variantId:start.variants[0].id,quantity:4,rate:80,gstRate:0}]},seller);
 const o=s.orders[0],line=o.lines[0];
 s=applyStockV2(s,'dispatch',{orderId:o.id,reference:'TEST',lines:[{lineId:line.id,quantity:4}]},warehouse.id);
 assert.throws(()=>receipt(s,'Short supply',80,5,'Submitted'),/Short quantity exceeds/);
 assert.throws(()=>receipt(s,'Return',80,3,'Submitted'),/billed dispatch/);
 const submitted=receipt(s,'Short supply',80,3,'Submitted');
 assert.equal(submitted.shortages?.length,0);
 s=applyStockV2Page(submitted,'payment-review',{paymentId:submitted.payments.at(-1)!.id,status:'Verified',reviewNote:'UPI checked'},accounts);
 const claim=s.shortages![0];
 assert.equal(claim.quantity,3);
 assert.equal(s.payments.at(-1)!.details?.claimValue,'240.00');
 s=applyStockV2Page(s,'shortage',{claimId:claim.id,decision:'Approved',note:'Confirmed'},accounts);
 assert.throws(()=>receipt(s,'',240),/outstanding/);
 s=applyStockV2(s,'bill',{orderId:o.id,reference:'TEST-BILL',movementIds:[claim.movementId]},accounts.id);
 assert.deepEqual(orderLedger(s,o),{billed:320,paid:80,credits:240,due:0,advance:0});
 assert.equal(stockOnHand(s,line.variantId),96);
});
test('short supply posts credit once after approval without inventing stock',()=>{
 const s=collectionFixture(),o=s.orders[0];
 assert.throws(()=>receipt(s,'Short supply',300,8),/exceeds/);
 assert.throws(()=>receipt(s,'Short supply',300,3),/value exceeds/);
 let next=receipt(s,'Short supply',300,2);
 const claimId=next.shortages![0].id;
 assert.equal(orderLedger(next,o).credits,0);
 assert.equal(next.payments.at(-1)?.details?.shortageIds,claimId);
 next=applyStockV2Page(next,'shortage',{claimId,decision:'Approved',note:'Confirmed'},accounts);
 assert.equal(orderLedger(next,o).due,72);
 assert.deepEqual(next.movements,s.movements);
 assert.throws(()=>applyStockV2Page(next,'shortage',{claimId,decision:'Approved',note:'Again'},accounts));
});
test('rejected receipts open no returns and verified return restores stock only after inspection',()=>{
 const s=collectionFixture(),o=s.orders[0],submitted=receipt(s,'Return',300,1,'Submitted');
 const paymentId=submitted.payments.at(-1)!.id;
 const review=(status:string)=>applyStockV2Page(submitted,'payment-review',{paymentId,status,reviewNote:'Reviewed'},accounts);
 assert.equal(review('Rejected').returnHandovers?.length,0);
 assert.throws(()=>receipt(submitted,'Part payment'),/previous receipt/);
 let next=review('Verified');
 const returnId=next.returnHandovers![0].id;
 assert.equal(next.payments.at(-1)?.details?.returnId,returnId);
 next=applyStockV2Page(next,'return-decision',{returnId,decision:'Approved'},sm);
 assert.equal(orderLedger(next,o).credits,0);
 assert.equal(stockOnHand(next,o.lines[0].variantId),93);
 next=applyStockV2Page(next,'return-receive',{returnId,inspected:true,lines:[{linkedOrderLineId:o.lines[0].id,quantity:1}]},warehouse);
 assert.equal(stockOnHand(next,o.lines[0].variantId),94);
 assert.equal(orderLedger(next,o).due,166.4);
});

test('delivery cheque needs one SM approval per collector and receipt, then accounts verification',()=>{
 let s=collectionFixture();
 const o=s.orders[0],orderId=o.id;
 const collect=(actor=seller)=>applyStockV2Page(s,'payment',{orderId,kind:'Payment',mode:'Cheque',status:'Submitted',
   amount:200,reference:'123456',referenceNumber:'123456',collection:{reason:'Part payment'}},actor);
 assert.throws(()=>collect(),/SM approval/);
 s=applyStockV2Page(s,'cheque-request',{orderId},seller);
 const request=s.chequeRequests![0];
 assert.equal(request.limit,560.8);
 assert.throws(()=>applyStockV2Page(s,'cheque-request',{orderId},seller),/already exists/);
 assert.throws(()=>collect(),/SM approval/);
 const decide=(actor:any)=>applyStockV2Page(s,'cheque-decision',{requestId:request.id,decision:'Approved'},actor);
 assert.throws(()=>decide(accounts),/Only SM/);
 s=decide(sm);
 assert.throws(()=>decide(sm),/pending/);
 assert.throws(()=>collect(warehouse),/SM approval/);
 assert.throws(()=>applyStockV2Page(s,'payment',{orderId,kind:'Payment',mode:'Cheque',amount:200,reference:'auto'},seller),/cheque number/);
 s=collect();
 assert.equal(s.chequeRequests![0].status,'Used');
 assert.equal(orderLedger(s,o).due,560.8);
 s=applyStockV2Page(s,'payment-review',{paymentId:s.payments.at(-1)!.id,status:'Verified',reviewNote:'Cleared'},accounts);
 assert.equal(orderLedger(s,o).due,360.8);
 assert.throws(()=>applyStockV2Page(s,'payment',{orderId,kind:'Payment',mode:'Cheque',amount:360.8,reference:'654321',referenceNumber:'654321'},seller),/SM approval/);
});
test('pre-bill cheque uses dispatched value only and rejection blocks payment',()=>{
 let s=collectionFixture();
 s.bills=[];
 const orderId=s.orders[0].id;
 s=applyStockV2Page(s,'cheque-request',{orderId},seller);
 assert.equal(s.chequeRequests![0].limit,560.8);
 s=applyStockV2Page(s,'cheque-decision',{requestId:s.chequeRequests![0].id,decision:'Rejected'},sm);
 assert.throws(()=>applyStockV2Page(s,'payment',{orderId,kind:'Payment',mode:'Cheque',amount:560.8,reference:'654321',referenceNumber:'654321'},seller),/SM approval/);
 const fresh=booked();
 assert.throws(()=>applyStockV2Page(fresh,'cheque-request',{orderId:fresh.orders[0].id},seller),/dispatched/);
});

function deliveryFixture(timing='At Delivery'){
 let s=fixture();
 s=applyStockV2Page(s,'order',{side:'Sales',party:'Test',details:{deliveryMode:'Delivery',cashTiming:timing},lines:[{variantId:s.variants[0].id,quantity:4,rate:80,gstRate:0}]},seller);
 const orderId=s.orders[0].id,warehouseId='W';
 s=applyStockV2Page(s,'docket-create',{orderIds:[orderId],warehouseId},warehouse);
 s=applyStockV2Page(s,'consignment',{warehouseId,docketIds:s.dockets!.map(d=>d.id)},warehouse);
 const action={warehouseId,consignmentId:s.consignments![0].id,assignedTo:'rahul'};
 s=applyStockV2Page(s,'bundle-tag',action,warehouse);
 s=applyStockV2Page(s,'bundle-handover',action,warehouse);
 const agent={...seller,username:'rahul',role:'Delivery',roles:['Delivery']};
 const movementId=s.movements.find(m=>m.kind==='Dispatch')!.id;
 const check={orderId,taskId:action.consignmentId,proof:'door.jpg',items:[{movementId,dispatched:4,short:3}],collect:80};
 return {s,agent,check};
}
test('doorstep shortage adjusts collection before billing, with a single credit after approval',()=>{
 let {s,agent,check}=deliveryFixture();
 assert.throws(()=>applyStockV2Page(s,'delivery-check',check,seller),/active bundle/);
 for(const invalid of [{proof:''},{items:[]},{collect:320},{items:[{...check.items[0],short:5}]}])
   assert.throws(()=>applyStockV2Page(s,'delivery-check',{...check,...invalid},agent));
 assert.equal(s.shortages?.length||0,0);
 s=applyStockV2Page(s,'delivery-check',check,agent);
 const stop=s.deliveryTasks![0].routeStops[0];
 assert.equal(stop.amountToPay,80);
 assert.equal(stop.picked,false);
 assert.equal(stop.deliveryCheck?.value,240);
 assert.equal(s.shortages![0].quantity,3);
 assert.throws(()=>applyStockV2Page(s,'delivery-check',check,agent));
 const receipt={orderId:check.orderId,deliveryTaskId:check.taskId,amount:80,mode:'UPI',kind:'Payment',reference:'TEST-80',status:'Submitted'};
 assert.throws(()=>applyStockV2Page(s,'payment',{...receipt,amount:320},agent));
 s=applyStockV2Page(s,'payment',receipt,agent);
 assert.equal(s.deliveryTasks![0].routeStops[0].collectionStatus,'Collected');
 s=applyStockV2(s,'bill',{orderId:check.orderId,reference:'INV',movementIds:[check.items[0].movementId]},1);
 s=applyStockV2Page(s,'payment-review',{paymentId:s.payments[0].id,status:'Verified',reviewNote:'OK'},warehouse);
 assert.equal(orderLedger(s,s.orders[0]).due,240);
 s=applyStockV2(s,'shortage',{claimId:s.shortages![0].id,decision:'Approved',note:'OK'},1);
 assert.equal(orderLedger(s,s.orders[0]).due,0);
 assert.equal(stockOnHand(s,s.variants[0].id),96);
});
test('normal, missing and later delivery stops only open collection when due',()=>{
 for(const [timing,short,collect] of [['At Delivery',0,320],['At Delivery',4,0],['Later',1,0]] as const){
   const {s,check,agent}=deliveryFixture(timing);
   const result=applyStockV2Page(s,'delivery-check',{...check,collect,items:[{...check.items[0],short}]},agent);
   const stop=result.deliveryTasks![0].routeStops[0];
   assert.equal(stop.picked,!collect);
   assert.equal(stop.delivered,short!==4);
   assert.equal(stop.paymentRequired,!!collect);
   assert.equal(result.payments.length,0);
 }
});
