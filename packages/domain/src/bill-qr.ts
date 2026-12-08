import type {AppSnapshot,AppUser} from './index.js';
export type BillQrTarget={side:'Sales'|'Purchase';orderId:string};
export type BillQrAction={view:string;step?:string};
export type BillQrResult={target:BillQrTarget;workspace:'old'|'new';warehouseId:string;createdAt:string;state:'action'|'wait'|'done';message:string;milestone:string;milestones:{label:string;state:'done'|'current'|'waiting'}[];action?:BillQrAction};
export type BillQrFacts={target:BillQrTarget;workspace:'old'|'new';warehouseId:string;createdAt:string;ownerId:number;cancelled:boolean;historical:boolean;warehouseDone:boolean;warehouseReady:boolean;deliveryRequired:boolean;deliveryDone:boolean;tasks:{id:string;assignedTo:string;status:string;cashDue:boolean}[];selfCollection:boolean;paymentBefore:boolean;due:number;unverified:number;collectors:string[];billingDue:boolean;dockets:boolean;consignment:boolean;claimedBy?:number};
function resolveBillQrForRoles(f:BillQrFacts,u:Pick<AppUser,'id'|'username'|'role'|'roles'|'warehouseIds'>):BillQrResult{
 const roles=[u.role,...u.roles||[]],has=(...names:string[])=>roles.some(r=>names.includes(r)),admin=has('Admin'),isSales=f.target.side==='Sales',mine=f.tasks.filter(t=>t.assignedTo.split(',').map(n=>n.trim().toLowerCase()).includes(u.username.toLowerCase())),collector=f.collectors.includes(u.username.toLowerCase()),financeDone=f.due<=0.01&&!f.unverified;
 const paymentReady=f.paymentBefore||(isSales?(f.deliveryRequired?f.deliveryDone:f.warehouseDone):f.warehouseDone);
 const cashDue=f.tasks.some(t=>t.cashDue);
 const finished=f.warehouseDone&&(!f.deliveryRequired||f.deliveryDone)&&financeDone&&!f.billingDue&&!cashDue;
 const needsPlanning=isSales&&f.deliveryRequired&&!f.warehouseDone&&f.dockets&&!f.tasks.length,needsAcceptance=isSales&&f.deliveryRequired&&!f.warehouseDone&&f.tasks.length>0&&f.tasks.every(t=>t.status==='Planned');
 const warehouseLabel=isSales?'Warehouse picking / dispatch':'Warehouse receipt / GRC';
 const milestone=f.cancelled?'Cancelled':f.historical?'Historical at stock closing':!isSales&&f.deliveryRequired&&!f.deliveryDone?'Supplier pickup / transport':needsPlanning?'Delivery planning / assignment':needsAcceptance?'Assigned pickup / staff acceptance':!f.warehouseDone?warehouseLabel:f.deliveryRequired&&!f.deliveryDone?'Delivery execution':f.billingDue?'Accounts billing':cashDue&&f.deliveryDone?'Cash handover':!financeDone?(f.unverified?'Accounts payment verification':'Payment / collection'):'Completed';
 const steps=[{label:'Order booked',done:true},{label:warehouseLabel,done:f.warehouseDone},...(f.deliveryRequired?[{label:isSales?'Delivery':'Supplier pickup',done:f.deliveryDone}]:[]),...(cashDue?[{label:'Cash handover',done:false}]:[]),{label:'Payment reconciled',done:financeDone},...(f.workspace==='new'?[{label:'Movement billing',done:!f.billingDue}]:[])];
 if(!isSales&&f.deliveryRequired)[steps[1],steps[2]]=[steps[2],steps[1]];
 let first=true;const milestones=steps.map(s=>({label:s.label,state:s.done?'done' as const:first?(first=false,'current' as const):'waiting' as const}));
 const result:BillQrResult={target:f.target,workspace:f.workspace,warehouseId:f.warehouseId,createdAt:f.createdAt,state:'wait',message:'Wait for the current milestone to finish.',milestone,milestones};
 const done=(message:string)=>({...result,state:'done' as const,message});const wait=(message:string)=>({...result,message});const act=(message:string,view:string,step?:string)=>({...result,state:'action' as const,message,action:{view,step}});
 if(f.cancelled||f.historical||finished)return done(f.historical?'Already done: historical bill at the stock closing. No automatic stock work.':f.cancelled?'Already done: this bill is cancelled.':'Already done: all recorded milestones are complete.');
 if(has('Data Analyst','Owner','Genesis Operator')&&!admin)return wait('Read-only status: this login has no operational step on this bill.');
 if(!admin&&u.warehouseIds?.length&&!u.warehouseIds.includes(f.warehouseId)&&has('Warehouse Manager','Delivery Manager','Delivery','In Delivery','Out Delivery'))return wait('Wait: this bill is outside your assigned warehouse.');
 if(has('Warehouse Manager')||admin){
  if(!f.warehouseDone&&(needsPlanning||needsAcceptance)&&!admin&&!has('Delivery Manager'))return wait(needsPlanning?'Your goods check is done. Wait for Delivery Manager to bundle and assign this bill.':'Wait for the assigned delivery staff to accept the pickup before warehouse handover.');
  if(!f.warehouseDone&&!((needsPlanning||needsAcceptance)&&(admin||has('Delivery Manager')))&&!( !isSales&&f.deliveryRequired&&!f.deliveryDone&&(admin||has('Delivery Manager')))){if(f.claimedBy&&f.claimedBy!==u.id)return wait('Wait: another staff member currently owns this warehouse job.');if(!isSales&&f.deliveryRequired&&!f.deliveryDone)return wait('Wait for the assigned supplier pickup to reach the warehouse.');return act(isSales?'Next: check, prepare and hand over the remaining bill quantities.':'Next: physically receive this PO and record the GRC.',isSales?'WarehouseDispatch':'Receipts',isSales?(f.selfCollection?'self':'check'):(f.selfCollection?'receive':'dealer'));}
  if(!admin&&!has('Delivery Manager','Accounts','Delivery','In Delivery','Out Delivery','Collection Agent'))return done('Already done: your warehouse step is complete. The bill is now at '+milestone+'.');
 }
 if((has('Delivery Manager')||admin)&&f.deliveryRequired){
  if(!f.deliveryRequired)return done('Already done: this bill does not require an internal transport assignment.');
  if(isSales&&!f.warehouseReady&&!f.warehouseDone)return wait('Wait for warehouse preparation before assigning delivery.');
  if(!f.tasks.length)return act('Next: assign transport for this bill.','Delivery',isSales?(f.dockets&&!f.consignment?'bundle':'tag'):'pickup');
  if(!f.deliveryDone)return wait('Wait for the assigned delivery staff to complete transport.');
  if(!admin&&!has('Accounts','Delivery','In Delivery','Out Delivery','Collection Agent'))return done('Already done: transport is complete. Current milestone: '+milestone+'.');
 }
 if(has('Delivery','In Delivery','Out Delivery')&&(mine.length||!has('Collection Agent','Accounts'))){
  if(!mine.length)return wait('Wait: this bill has not been assigned to your delivery ID.');
  if(isSales&&!f.warehouseReady&&!f.warehouseDone&&mine.some(t=>t.status!=='Delivered'))return wait('Wait for warehouse preparation before collecting this bill.');
  if(!f.deliveryDone&&mine.some(t=>t.status!=='Delivered'))return act('Next: open your assigned pickup / delivery job.',mine.every(t=>t.status==='Planned')?'NewAssignment':'CurrentDelivery');
  if(mine.some(t=>t.cashDue)&&mine.some(t=>t.status!=='Delivered'))return wait('Your bill transport is done. Wait for the complete route / warehouse receipt before cash handover.');
  if(mine.some(t=>t.cashDue))return act('Next: complete the recorded cash handover for this delivery.','CurrentDelivery');
  if(!has('Collection Agent'))return done('Already done: your delivery is complete. Current milestone: '+milestone+'.');
 }
 if(has('Accounts')||admin){
  if(f.workspace==='new'&&!f.warehouseDone&&!f.billingDue&&!f.unverified&&f.due<=0.01)return wait('Wait for a confirmed receipt / dispatch before billing this order.');
  if(f.billingDue)return act('Next: bill confirmed stock movements.',f.workspace==='new'?'Billing':'Payments');
  if(f.unverified)return act('Next: verify the submitted payment proof.','Payments');
  if(!financeDone){if(!paymentReady)return wait('Wait for the required physical milestone before settling this bill.');return act('Next: reconcile the remaining bill payment.','Payments');}
  return done('Already done: payment is reconciled. Current milestone: '+milestone+'.');
 }
 if(has('Collection Agent')){
  if(!isSales||!collector)return wait('Wait: collection of this bill is not assigned to your ID.');
  if(financeDone)return done('Already done: this bill is paid and reconciled.');
  if(f.unverified)return wait('Already submitted: wait for Accounts to verify the payment.');
  if(!paymentReady)return wait('Wait for delivery / handover before collecting this bill.');
  return act('Next: record collection against this bill.','Payments');
 }
 if(has('Sales','Purchaser'))return f.ownerId===u.id||u.username.toLowerCase()==='sm'?done('Already done: order booking is complete. Current milestone: '+milestone+'.'):wait('Wait: this bill belongs to another booking ID.');
 return wait('Wait: your role has no actionable step at this milestone.');
}
/** Keep only this bill's references in an existing authorised snapshot; shared delivery jobs keep their complete route. */
export function focusBillSnapshot(s:AppSnapshot,target:BillQrTarget,preserveDeliveryRoute=true):AppSnapshot{
 const selected=(o:{id:string;cartId?:string})=>o.id===target.orderId||o.cartId===target.orderId;
 const po=target.side==='Purchase'?s.purchaseOrders.filter(selected):[],so=target.side==='Sales'?s.salesOrders.filter(selected):[],ids=new Set([target.orderId,...po.map(o=>o.id),...so.map(o=>o.id)]);
 const tasks=s.deliveryTasks.filter(t=>t.side===target.side&&[t.linkedOrderId,...t.linkedOrderIds||[]].some(id=>ids.has(id))),routeIds=new Set(tasks.flatMap(t=>[t.linkedOrderId,...t.linkedOrderIds||[]]));
 const related=(o:{id:string;cartId?:string})=>selected(o)||preserveDeliveryRoute&&(routeIds.has(o.id)||!!(o.cartId&&routeIds.has(o.cartId)));
 const relatedIds=new Set([...ids,...s.purchaseOrders.filter(related).flatMap(o=>[o.id,o.cartId||o.id]),...s.salesOrders.filter(related).flatMap(o=>[o.id,o.cartId||o.id])]);
 const dockets=s.deliveryDockets.filter(d=>relatedIds.has(d.salesOrderId));
 return {...s,purchaseOrders:s.purchaseOrders.filter(related),salesOrders:s.salesOrders.filter(related),payments:s.payments.filter(p=>relatedIds.has(p.linkedOrderId)),ledgerEntries:s.ledgerEntries.filter(l=>relatedIds.has(l.linkedOrderId)),deliveryTasks:tasks,receiptChecks:s.receiptChecks.filter(r=>relatedIds.has(r.purchaseOrderId)),deliveryDockets:dockets,deliveryConsignments:s.deliveryConsignments.filter(c=>c.docketIds.some(id=>dockets.some(d=>d.id===id))),notes:s.notes.filter(n=>relatedIds.has(n.entityId))};
}

/** Prefer work in the scanned module only when the authenticated actor has that capability. */
export function resolveBillQr(f:BillQrFacts,u:Pick<AppUser,'id'|'username'|'role'|'roles'|'warehouseIds'>,module?:string):BillQrResult{
 const roles=[u.role,...u.roles||[]],admin=roles.includes('Admin');
 const requested=(!module?[]:(['Receipts','Dispatch','WarehouseDispatch'].includes(module)?['Warehouse Manager']:['Delivery'].includes(module)?['Delivery Manager']:['CurrentDelivery','NewAssignment'].includes(module)?['Delivery','In Delivery','Out Delivery']:['Payments','Billing'].includes(module)?['Accounts','Collection Agent']:[]));
 const available=(requested||[])?.filter(r=>roles.includes(r as AppUser['role'])||admin&&['Warehouse Manager','Delivery Manager','Accounts'].includes(r));
 return resolveBillQrForRoles(f,available?.length?{...u,role:available[0] as AppUser['role'],roles:available as AppUser['role'][]}:u);
}
