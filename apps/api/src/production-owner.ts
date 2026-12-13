import {orderLedger,type StockV2} from './stock-v2.js';

export function productionOwnerRows(states:StockV2[],staff:any[],start:number,end:number){
 const people=new Map(staff.map(u=>[Number(u.id),u]));
 const facts:any[]=[],payments:any[]=[],receipts:any[]=[],returns:any[]=[],tasks:any[]=[],consignments:any[]=[];
 const inRange=(date:string)=>Date.parse(date)>=start&&Date.parse(date)<end;
 for(const state of states){
  const cutoff=Date.parse(state.opening!.cutoff);
  const active=new Set<string>();
  for(const order of state.orders){
   if(Date.parse(order.createdAt)<cutoff)continue;
   const units=order.lines.reduce((n,l)=>n+l.quantity-l.cancelled,0);
   if(units<=0)continue;
   active.add(order.id);
   const ledger=orderLedger(state,order);
   const owner=people.get(order.createdBy);
   const value=Math.round(order.lines.reduce((n,l)=>n+(l.quantity-l.cancelled)*l.rate*(100+l.gstRate),0))/100;
   const fulfilled=order.lines.reduce((n,l)=>n+l.fulfilled,0);
   const pending=state.payments.filter(p=>p.orderId===order.id&&p.status==='Submitted');
   const task=(state.deliveryTasks||[]).filter(t=>t.linkedOrderId===order.id||t.linkedOrderIds?.includes(order.id)).at(-1);
   const purchase=order.side==='Purchase';
   const goodsPending=fulfilled<units||(!purchase&&order.details?.deliveryMode!=='Self Collection'&&task?.status!=='Delivered');
   const status=fulfilled<units?(fulfilled?'Partial':'Booked'):purchase?'Received':goodsPending?'Dispatched':'Delivered';
   facts.push({side:order.side,reference:order.id,ids:order.lines.map(l=>l.id),party:order.party,owner_id:order.createdBy,
    username:owner?.username,full_name:owner?.full_name,created_at:order.createdAt,quantity:units,received:fulfilled,
    goods_value:value,bill:value,statuses:[status],goods_pending:goodsPending,ledger_pending:ledger.due,verified:ledger.paid,
    unverified:pending.length,oldest_unverified:pending[0]?.createdAt,collector_username:order.collectorUsername,
    assigned_to:task?.assignedTo,task_status:task?.status});
  }
  for(const p of state.payments){
   if(!active.has(p.orderId)||!inRange(p.createdAt))continue;
   const review=state.audit.find(a=>a.action==='payment-review'&&a.id===p.id);
   payments.push({side:state.orders.find(o=>o.id===p.orderId)?.side,linked_order_id:p.orderId,verification_status:p.status,
    amount:p.kind==='Refund'?-p.amount:p.amount,created_by:people.get(Number(p.createdBy))?.username,verified_by:people.get(Number(review?.actor))?.username});
  }
  for(const m of state.movements){
   if(!m.orderId||!active.has(m.orderId)||!inRange(m.createdAt))continue;
   if(m.kind==='Receipt')receipts.push({receiver_id:m.actor,count:1,quantity:m.quantity});
   if(m.kind==='Sales return')returns.push({received_by:people.get(m.actor)?.username,count:1,quantity:m.quantity});
  }
  for(const t of state.deliveryTasks||[])if(inRange(t.createdAt))tasks.push({assigned_to:t.assignedTo,side:t.side,status:t.status,linked_order_id:t.linkedOrderId,linked_order_ids_json:t.linkedOrderIds});
  for(const d of state.consignments||[])if(inRange(d.createdAt))consignments.push(d.createdBy);
 }
 return {facts,payments,receipts,returns,tasks,consignments};
}
