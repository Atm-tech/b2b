import type {StockV2,Movement} from './stock-v2.js';
export type FifoAllocation={sourceMovementId:string;quantity:number;unitCost:number;receiptReference:string;receivedAt:string};
export type FifoLot=FifoAllocation&{variantId:string;orderId?:string};
export function fifoLots(s:Pick<StockV2,'movements'>):FifoLot[]{
 const lots:FifoLot[]=[];
 for(const m of s.movements){
  if(m.quantity>0){
   if(m.kind==='Sales return'&&m.condition&&m.condition!=='Normal')continue;
   let cost=m.rate;
   if(m.kind==='Sales return'){const original=s.movements.find(o=>o.id===m.reference);const allocations=original?.allocations;if(allocations?.length)cost=allocations.reduce((n,a)=>n+a.quantity*a.unitCost,0)/allocations.reduce((n,a)=>n+a.quantity,0);}
   lots.push({sourceMovementId:m.id,variantId:m.variantId,quantity:m.quantity,unitCost:cost,receiptReference:m.reference,receivedAt:m.createdAt,orderId:m.orderId});
  }else if(m.quantity<0){
   let remaining=-m.quantity;
   const candidates=lots.filter(l=>l.variantId===m.variantId&&l.quantity>0).sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt));
   if(m.allocations?.length){for(const a of m.allocations){const l=lots.find(l=>l.sourceMovementId===a.sourceMovementId&&l.variantId===m.variantId);if(!l||a.quantity<=0||a.quantity>l.quantity+1e-8)throw Error('FIFO lot allocation is inconsistent.');l.quantity-=a.quantity;remaining-=a.quantity;}}
   else for(const l of candidates){const used=Math.min(l.quantity,remaining);l.quantity-=used;remaining-=used;if(remaining<=1e-8)break;}
   if(Math.abs(remaining)>1e-8)throw Error('FIFO movement exceeds the received stock.');
  }
 }
 return lots.filter(l=>l.quantity>1e-8).sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt));
}
export function allocateFifo(s:StockV2,variantId:string,quantity:number):FifoAllocation[]{
 let remaining=quantity;const allocations:FifoAllocation[]=[];
 for(const l of fifoLots(s).filter(l=>l.variantId===variantId)){const take=Math.min(l.quantity,remaining);if(take>0)allocations.push({sourceMovementId:l.sourceMovementId,quantity:take,unitCost:l.unitCost,receiptReference:l.receiptReference,receivedAt:l.receivedAt});remaining-=take;if(remaining<=1e-8)break;}
 if(remaining>1e-8)throw Error('Insufficient received stock for this barcode and MRP.');return allocations;
}
