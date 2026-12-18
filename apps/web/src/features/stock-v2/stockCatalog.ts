import type {Editor,State,StockRequest,Variant} from './types';
export function stockFirstCatalog(variants:Variant[],stock:State['stock'],query=''){
 const available=new Map(stock.map(r=>[r.variantId,r.available]));const q=query.trim().toLowerCase();
 return variants.filter(p=>!q||`${p.name} ${p.barcode} ${(p.additionalBarcodes||[]).join(' ')} ${p.mrp}`.toLowerCase().includes(q)).sort((a,b)=>Number((available.get(b.id)||0)>0)-Number((available.get(a.id)||0)>0)||a.name.localeCompare(b.name)||a.mrp-b.mrp||a.barcode.localeCompare(b.barcode));
}
export function cartStockRequest(requests:StockRequest[],editor:Editor,row:Record<string,string>){return [...requests].reverse().find(r=>r.cartId===editor.values.cartId&&r.cartLineId===row.cartLineId&&r.variantId===row.variantId&&r.requestedTotal===Number(row.requestedQuantity));}
export function reconcileStockRequests(editor:Editor,requests:StockRequest[]):Editor{
 let changed=false;const lines=editor.lines.map(row=>{const r=cartStockRequest(requests,editor,row);if(!r||r.status==='Used')return row;
  const quantity=String(r.status==='Approved'?r.requestedTotal:r.availableAtRequest),stockRequestId=r.status==='Approved'?r.id:'';
  if(row.quantity===quantity&&(row.stockRequestId||'')===stockRequestId)return row;changed=true;return {...row,quantity,stockRequestId};
 });return changed?{...editor,lines}:editor;
}
