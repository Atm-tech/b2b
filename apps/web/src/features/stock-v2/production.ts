import {isAssignedOperationsTask,isSalesTeamManager,type AppUser} from '@aapoorti-b2b/domain';
import type {State} from './types';

export function productionDemand(s:State){
 const waiting=new Map<string,number>();
 for(const r of s.stockRequests||[])if(r.status==='Approved'){
  waiting.set(r.variantId,(waiting.get(r.variantId)||0)+r.requestedTotal);
 }
 return s.stock.flatMap(row=>{
  // Used approvals already contribute to reserved. Do not add the cart again.
  const approved=waiting.get(row.variantId)||0;
  const shortage=Math.max(0,row.reserved+approved-row.onHand);
  return shortage>0?[{...row,approved,shortage}]:[];
 }).sort((a,b)=>b.shortage-a.shortage);
}

export function productionAttention(s:State,user:AppUser,modules:string[],users:AppUser[]=[user]){
 const roles=new Set([user.role,...user.roles||[]]);
 const manager=isSalesTeamManager(user);
 const items:{module:string;title:string;count:number}[]=[];
 const add=(module:string,title:string,count:number)=>{
  if(count>0&&modules.includes(module))items.push({module,title,count});
 };
 const pending=(side:'Sales'|'Purchase')=>s.orders.filter(o=>o.side===side&&o.lines.some(l=>l.fulfilled+l.cancelled<l.quantity)).length;
 const requests=s.stockRequests||[];
 if(manager)add('Stock Approvals','Short supply awaiting SM approval',(s.shortages||[]).filter(c=>c.status==='Reported').length);
 if(manager)add('Stock Approvals','Awaiting SM approval',requests.filter(r=>r.status==='Pending').length);
 add('Stock Approvals','Approved carts to book',new Set(requests.filter(r=>r.createdBy===user.id&&r.status==='Approved').map(r=>r.cartId)).size);
 if(roles.has('Purchaser'))add('Demand','Products short',productionDemand(s).length);
 if(roles.has('Sales')||roles.has('Data Analyst'))add('SalesOrders','Sales orders awaiting fulfilment',pending('Sales'));
 if(roles.has('Purchaser')||roles.has('Data Analyst'))add('PurchaseOrders','Purchase orders awaiting receipt',pending('Purchase'));
 add('Dispatch','Sales orders to dispatch',pending('Sales'));
 add('Receipts','Purchase orders to receive',pending('Purchase'));
 const billed=new Set(s.bills.flatMap(b=>b.movementIds));
 add('Billing','Receipts and dispatches to bill',s.movements.filter(m=>['Receipt','Dispatch'].includes(m.kind)&&!billed.has(m.id)).length);
 if(roles.has('Accounts')||roles.has('Admin'))add('Payments','Payments to verify',s.payments.filter(p=>p.status==='Submitted').length);
 if(manager)add('Payments','Cheques awaiting approval',(s.chequeRequests||[]).filter(r=>r.status==='Pending').length);
 const collector=roles.has('Collection Agent')&&!roles.has('Admin')&&!roles.has('Accounts');
 if(collector){
  const assigned=new Set(s.orders.filter(o=>o.side==='Sales'&&
    (o.createdBy===user.id||o.collectorUsername?.toLowerCase()===user.username.toLowerCase())&&
    ((o.details?.paymentMode||'Cash')!=='Cash'||o.details?.cashTiming==='Later')).map(o=>o.id));
  const submitted=new Set(s.payments.filter(p=>p.status==='Submitted').map(p=>p.orderId));
  add('Payments','Collections due',s.ledger.filter(l=>l.due>0&&assigned.has(l.orderId)&&!submitted.has(l.orderId)).length);
 }else add('Payments','Orders with balances due',s.ledger.filter(l=>l.due>0).length);
 add('Shortages','Shortages to review',(s.shortages||[]).filter(r=>r.status==='Reported').length);
 const side=roles.has('Delivery')?null:roles.has('In Delivery')?'Purchase':roles.has('Out Delivery')?'Sales':null;
 const tasks=(s.deliveryTasks||[]).filter(t=>t.status!=='Delivered'&&!(t.side==='Purchase'&&t.status==='Handed Over')&&
  (roles.has('Delivery Manager')||roles.has('Admin')||((!side||side===t.side)&&isAssignedOperationsTask(t.assignedTo,user,users))));
 if(!manager&&!roles.has('Warehouse Manager')&&!roles.has('Admin')){
  add('Returns','My open returns',(s.returnHandovers||[]).filter(r=>r.ownerId===user.id&&['Pending SM','Approved','Discrepancy'].includes(r.status)).length);
 }
 add('NewAssignment','New assignments',tasks.filter(t=>t.status==='Planned').length);
 add('CurrentDelivery','Open delivery tasks',tasks.filter(t=>t.status!=='Planned'||!modules.includes('NewAssignment')).length);
 if(manager)add('Returns','Returns awaiting SM review',(s.returnHandovers||[]).filter(r=>['Pending SM','Discrepancy'].includes(r.status)).length);
 if(roles.has('Warehouse Manager'))add('Returns','Returns to receive',(s.returnHandovers||[]).filter(r=>r.status==='Approved').length);
 return items;
}
