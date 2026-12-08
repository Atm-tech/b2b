import type {AppSnapshot} from '@aapoorti-b2b/domain';
export type AnalysisOrder={needsBilling:boolean;complete:boolean;historical:boolean;id:string;side:'SO'|'PO';party:string;owner:string;ownerId:number;warehouse:string;createdAt:string;quantity:number;pending:number;value:number;statuses:string[];next:string;lines:{id:string;sku:string;quantity:number;pending:number}[];cancelled:boolean};
const done=new Set(['Delivered','Closed','Self Pickup','Received']);
export function analysisOrders(s:AppSnapshot):AnalysisOrder[]{
 const rows=new Map<string,AnalysisOrder>(),lineIds=new Map<string,Set<string>>(),dueById=new Map<string,number>();
 for(const e of s.ledgerEntries){const key=e.side+':'+e.linkedOrderId;dueById.set(key,(dueById.get(key)||0)+Math.max(0,e.pendingAmount));}
 for(const [side,orders] of [['SO',s.salesOrders],['PO',s.purchaseOrders]] as const)for(const o of orders){
  const sale=side==='SO',a=o as AppSnapshot['salesOrders'][number],p=o as AppSnapshot['purchaseOrders'][number],id=o.cartId||o.id,key=side+':'+id;
  const quantity=sale?a.quantity:p.quantityOrdered,pending=o.status==='Cancelled'||done.has(o.status)?0:sale?Math.max(0,quantity-((o as typeof o & {fulfilledQuantity?:number}).fulfilledQuantity||0)):Math.max(0,p.quantityOrdered-p.quantityReceived);
  let row=rows.get(key);if(!row){row={needsBilling:false,complete:true,historical:side==='SO',id,side,party:sale?a.shopName:p.supplierName,owner:sale?a.salesmanName:p.purchaserName,ownerId:sale?a.salesmanId:p.purchaserId,warehouse:o.warehouseId,createdAt:o.createdAt,quantity:0,pending:0,value:0,statuses:[],next:'',lines:[],cancelled:true};rows.set(key,row);lineIds.set(key,new Set([id]));}lineIds.get(key)!.add(o.id);
  row.needsBilling||=!!(o as typeof o & {pendingBilling?:boolean}).pendingBilling;row.complete&&=done.has(o.status)||o.status==='Cancelled';row.historical&&=sale&&!!a.historicalAtClosing;row.quantity+=quantity;row.pending+=pending;row.value+=o.totalAmount||0;row.cancelled&&=o.status==='Cancelled';if(!row.statuses.includes(o.status))row.statuses.push(o.status);if(o.createdAt>row.createdAt)row.createdAt=o.createdAt;row.lines.push({id:o.id,sku:o.productSku,quantity,pending});
 }
 for(const row of rows.values()){
  const due=[...lineIds.get(row.side+':'+row.id)!].reduce((n,id)=>n+(dueById.get((row.side==='SO'?'Sales':'Purchase')+':'+id)||0),0);
  if(row.historical){row.pending=0;row.statuses.push('Historical at closing');row.next='Historical at closing / no automatic work item';continue;}
  row.next=row.cancelled?'Cancelled':row.side==='PO'?(row.pending>0?'Warehouse: receive remaining quantity / GRC':due>0?'Accounts: supplier payment':'Received / complete'):row.statuses.includes('Out for Delivery')?'Delivery: deliver and record proof':row.pending>0?(row.statuses.includes('Ready for Dispatch')?'Warehouse: dispatch':'Warehouse: pick and prepare'):due>0?'Collection / Accounts: collect balance':'Delivered / complete';
  if(row.needsBilling)row.next+=' / Accounts: bill confirmed movement';
 }
 return [...rows.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
}
export type StaffEvent={warehouseId?:string;actorId:number;kind:'Receipt'|'Dispatch';reference:string;quantity:number;at:string;flagged?:boolean};
export function receiptEvents(s:AppSnapshot):StaffEvent[]{return s.receiptChecks.map(r=>({warehouseId:r.warehouseId,actorId:r.receiverId,kind:'Receipt',reference:r.grcNumber,quantity:r.receivedQuantity,at:r.createdAt,flagged:r.flagged}));}
