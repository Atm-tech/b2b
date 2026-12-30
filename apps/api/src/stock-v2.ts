import {allocateFifo,type FifoAllocation} from './stock-v2-fifo.js';
import type {ReturnHandover,StockOffer} from './stock-v2-pages.js';
import type {StockWorkClaim} from './stock-v2-work.js';
import { randomUUID } from 'node:crypto';
import {articleCodes,commonBarcode,validateAdditionalBarcodes,stockRateReference,type DeliveryTask,type DeliveryDocket,type DeliveryConsignment,type NoteRecord} from '@aapoorti-b2b/domain';

export type Variant = { details?:Record<string,string>;id:string; additionalBarcodes?:string[]; barcode:string; mrp:number; name:string; purchaseRate:number; sellingRate:number };
export type OrderLine = { details?:Record<string,string>;id:string; variantId:string; quantity:number; rate:number; gstRate:number; fulfilled:number; cancelled:number };
export type Order = { orderNumber?:string; details?:Record<string,string>;id:string; side:'Purchase'|'Sales'; party:string; collectorUsername?:string;procurementRequestId?:string; createdBy:number; lines:OrderLine[]; createdAt:string };
export type Movement = { allocations?:FifoAllocation[]; condition?:'Normal'|'Expired'|'Damage';id:string; kind:'Picking hold'|'Opening'|'Receipt'|'Dispatch'|'Sales return'|'Purchase return'; variantId:string; quantity:number; orderId?:string; lineId?:string; rate:number; gstRate:number; reference:string; createdAt:string; actor:number };
export type Bill = { id:string; side:'Purchase'|'Sales'; orderId:string; movementIds:string[]; amount:number; reference:string; createdAt:string };
export type Payment = { details?:Record<string,string>;createdBy?:number;id:string; orderId:string; amount:number; kind:'Payment'|'Refund';status:'Submitted'|'Verified'|'Rejected'; reference:string; createdAt:string;reviewNote?:string };
export type Shortage={id:string;movementId:string;orderId:string;quantity:number;reason:string;status:'Reported'|'Approved'|'Rejected';createdBy:number;decidedBy?:number;note?:string};
export type StockRequest={urgentAt?:string;reminderCount?:number;id:string;cartId:string;cartLineId:string;variantId:string;requestedTotal:number;availableAtRequest:number;shortageQuantity:number;status:'Pending'|'Approved'|'Rejected'|'Cancelled'|'Used';createdBy:number;createdAt:string;decidedBy?:number;decisionAt?:string;note?:string;orderId?:string};
export type ChequeRequest = {
 id:string; orderId:string; requesterId:number; requester:string; limit:number; createdAt:string;
 status:'Pending'|'Approved'|'Rejected'|'Used'; decidedBy?:number; decidedAt?:string; paymentId?:string;
};
export type PickIssue={
 id:string;orderId:string;lineId:string;sku:string;article:string;party:string;
 kind:'Damage'|'Expired'|'Short';quantity:number;replace:number;reason:string;photo:boolean;
 pickerId:number;picker:string;at:string;status:'Pending'|'Approved'|'Rejected';
 reviewer?:string;reviewerId?:number;reviewedAt?:string;note?:string;
};
export type StockV2 = { pickIssues?:PickIssue[]; chequeRequests?:ChequeRequest[]; notes?:NoteRecord[];specialPrices?:StockOffer[];dockets?:DeliveryDocket[];consignments?:DeliveryConsignment[];deliveryTasks?:DeliveryTask[];returnHandovers?:ReturnHandover[];workClaims?:StockWorkClaim[];stockRequests:StockRequest[];variants:Variant[]; orders:Order[]; movements:Movement[]; bills:Bill[]; payments:Payment[];shortages:Shortage[]; imports:string[]; opening?:{cutoff:string; basis:string;sourceFile?:string;sourceSha256?:string;sourceQuantity?:number;sourceRows?:number}; audit:{at:string; actor:number; action:string; id:string}[] };
const orderDate = new Intl.DateTimeFormat('en-US', {
 timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric'
});
const monthNames = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];

function datedOrderNumber(order: Order, serial: number) {
 const date = order.details?.operationDate;
 const businessDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date) : undefined;
 const valid = businessDate && Number.isFinite(businessDate.getTime()) && businessDate.toISOString().slice(0,10) === date;
 const [month,day,year] = orderDate.format(valid ? businessDate : new Date(order.createdAt)).split('/');
 const start = Number(year) - (Number(month) < 4 ? 1 : 0);
 const fy = String(start).slice(-2) + '-' + String(start + 1).slice(-2);
 const prefix = order.side === 'Sales' ? 'SO' : 'PO';
 return prefix + '-' + String(serial).padStart(3,'0') + '-' + day + monthNames[Number(month)-1] + '-' + fy;
}

// Allocate before role filtering. Keep the original serial when upgrading short references.
export function assignOrderNumbers(orders: Order[]) {
 const last = { Purchase: 0, Sales: 0 };
 const missing: Order[] = [];
 for (const o of orders) {
  const match = /^(?:PO|SO)-(\d+)(-\d{2}[A-Z]{3}-\d{2}-\d{2})?$/.exec(o.orderNumber || '');
  if (!match) { missing.push(o); continue; }
  const serial = Number(match[1]);
  last[o.side] = Math.max(last[o.side], serial);
  if (!match[2]) o.orderNumber = datedOrderNumber(o, serial);
 }
 missing.sort((a,b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
 for (const o of missing) o.orderNumber = datedOrderNumber(o, ++last[o.side]);
}
export const emptyStockV2 = ():StockV2 => ({stockRequests:[],variants:[],orders:[],movements:[],bills:[],payments:[],shortages:[],imports:[],audit:[]});
export const money = (n:number) => Math.round((n+Number.EPSILON)*100)/100;
export const movementValue=(m:Movement)=>money(Math.abs(m.quantity)*m.rate*(1+(m.gstRate||0)/100));
const id = (prefix:string) => `${prefix}-${randomUUID()}`;
const text = (v:unknown,label:string) => {if(typeof v!=='string'||!v.trim()||v.length>300)throw Error(`Enter ${label}.`);return v.trim();};
const num = (v:unknown,label:string,zero=false) => {if(!['string','number'].includes(typeof v)||(typeof v==='string'&&!v.trim()))throw Error(`Enter ${label}.`);const n=Number(v);if(!Number.isFinite(n)||(zero?n<0:n<=0)||n>1e12)throw Error(`Invalid ${label}.`);return n;};
export const stockOnHand = (s:StockV2,variantId:string) => s.movements.filter(m=>m.variantId===variantId&&!(m.kind==='Sales return'&&m.condition&&m.condition!=='Normal')).reduce((n,m)=>n+m.quantity,0);
export const reservedStock = (s:StockV2,variantId:string) => s.orders.filter(o=>o.side==='Sales').flatMap(o=>o.lines).filter(l=>l.variantId===variantId).reduce((n,l)=>n+l.quantity-l.fulfilled-l.cancelled,0);
export function orderLedger(s:StockV2,o:Order) {
 const billed=money(s.bills.filter(b=>b.orderId===o.id).reduce((n,b)=>n+b.amount,0));
 const paid=money(s.payments.filter(p=>p.orderId===o.id&&(!p.status||p.status==='Verified')).reduce((n,p)=>n+(p.kind==='Refund'?-p.amount:p.amount),0));
 const returnCredits=s.movements.filter(m=>m.orderId===o.id&&m.kind===(o.side==='Sales'?'Sales return':'Purchase return')).reduce((n,m)=>n+movementValue(m),0);
 const shortageCredits=(s.shortages||[]).filter(c=>c.orderId===o.id&&c.status==='Approved').reduce((n,c)=>{const m=s.movements.find(m=>m.id===c.movementId);return n+(m&&s.bills.some(b=>b.movementIds.includes(m.id))?movementValue({...m,quantity:c.quantity}):0);},0);
 const credits=money(returnCredits+shortageCredits);
 return {billed,credits,paid,due:money(Math.max(0,billed-credits-paid)),advance:money(Math.max(0,paid-(billed-credits)))};
}
export function applyStockV2(source:StockV2,action:string,b:any,actor:number):StockV2 {
 // Validate on a copy: a rejected multi-line import cannot leave partial stock changes.
 const s:StockV2=structuredClone(source), now=new Date().toISOString();s.shortages||=[];s.stockRequests||=[];let ref='';
 const variant=(key:string)=>{const v=s.variants.find(v=>v.id===key);if(!v)throw Error('Select a Barcode + MRP variant.');return v;};
 const order=(key:string)=>{const o=s.orders.find(o=>o.id===key);if(!o)throw Error('Order not found in New version.');return o;};
 const movement=(kind:Movement['kind'],variantId:string,quantity:number,rate:number,reference:string,o?:Order,l?:OrderLine)=>{variant(variantId);const allocations=quantity<0?allocateFifo(s,variantId,-quantity):undefined;const m:Movement={allocations,id:id('MOV'),kind,variantId,quantity,rate,gstRate:l?.gstRate||0,reference,orderId:o?.id,lineId:l?.id,createdAt:now,actor};s.movements.push(m);return m;};
 const uniqueReference=(key:string)=>{if(s.imports.includes(key))throw Error('This document has already been posted.');s.imports.push(key);};
 if(action==='catalog-import') {
  const reference=text(b.reference,'import reference');uniqueReference(`catalog:${reference.toLowerCase()}`);
  if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>5000)throw Error('Import must contain 1–5,000 article variants.');
  const keys=new Set(s.variants.flatMap(v=>articleCodes(v).map(code=>JSON.stringify([code,v.mrp]))));
  for(const row of b.lines){const barcode=text(row.barcode,'barcode'),mrp=money(num(row.mrp,'MRP'));const additionalBarcodes=validateAdditionalBarcodes(barcode,row.additionalBarcodes);for(const code of [barcode,...additionalBarcodes]){const key=JSON.stringify([code,mrp]);if(keys.has(key))throw Error('This Barcode + MRP already exists.');keys.add(key);}s.variants.push({id:id('VAR'),barcode,...(additionalBarcodes.length?{additionalBarcodes}:{}),mrp,name:text(row.name,'article name'),purchaseRate:num(row.purchaseRate,'purchase rate',true),sellingRate:money(num(row.sellingRate??stockRateReference(num(row.purchaseRate,'purchase rate',true)),'selling rate',true))});}
  s.audit.push({at:now,actor,action,id:reference});return s;
 } else if(action==='variant') {
  const barcode=text(b.barcode,'barcode'),mrp=money(num(b.mrp,'MRP'));
  const additionalBarcodes=validateAdditionalBarcodes(barcode,b.additionalBarcodes);if(s.variants.some(v=>v.mrp===mrp&&commonBarcode(v,{barcode,additionalBarcodes})))throw Error('This Barcode + MRP already exists.');
  ref=id('VAR');s.variants.push({id:ref,barcode,...(additionalBarcodes.length?{additionalBarcodes}:{}),mrp,name:text(b.name,'article name'),purchaseRate:num(b.purchaseRate,'purchase rate',true),sellingRate:money(num(b.sellingRate??stockRateReference(num(b.purchaseRate,'purchase rate',true)),'selling rate',true))});
 } else if(action==='opening') {
  if(s.opening||s.movements.length||s.orders.length)throw Error('Opening stock can only be posted once, before any orders or movements.');
  const cutoff=text(b.cutoff,'stock cutoff date and time');if(!Number.isFinite(Date.parse(cutoff)))throw Error('Invalid cutoff.');
  if(!['Physical','ERP before unbilled dispatch'].includes(b.basis))throw Error('Select closing stock basis.');
  if(!Array.isArray(b.lines)||!b.lines.length)throw Error('Enter opening stock lines.');
  const seen=new Set<string>();for(const row of b.lines){if(seen.has(row.variantId))throw Error('Duplicate opening variant.');seen.add(row.variantId);const v=variant(row.variantId);const q=num(row.quantity,'closing quantity',true);const unbilled=num(row.unbilledQuantity??0,'dispatched unbilled quantity',true);const net=b.basis==='Physical'?q:q-unbilled;if(net<0)throw Error('Unbilled dispatch exceeds closing quantity.');movement('Opening',v.id,net,v.purchaseRate,cutoff);}
  s.opening={cutoff,basis:b.basis};ref='Opening';
 } else if(action==='stock-request') {
  if(!s.opening)throw Error('Post opening stock before requesting extra quantity.');
  variant(b.variantId);const cartId=text(b.cartId,'cart reference'),cartLineId=text(b.cartLineId,'cart line reference'),requestedTotal=num(b.requestedTotal,'requested total');
  const available=Math.max(0,stockOnHand(s,b.variantId)-reservedStock(s,b.variantId)),shortageQuantity=requestedTotal-available;if(shortageQuantity<=1e-8)throw Error('This quantity is available; no purchase request is needed.');
  const existing=s.stockRequests.find(r=>r.cartId===cartId&&r.cartLineId===cartLineId&&r.createdBy===actor&&['Pending','Approved'].includes(r.status));
  const previous=b.resendRequestId?s.stockRequests.find(r=>r.id===b.resendRequestId):undefined;
  if(b.resendRequestId){
   if(!previous||previous.createdBy!==actor||previous.cartId!==cartId||previous.cartLineId!==cartLineId||previous.variantId!==b.variantId||
     !['Pending','Rejected'].includes(previous.status)||(existing&&existing!==previous)||
     [...s.stockRequests].reverse().find(r=>r.createdBy===actor&&r.cartId===cartId&&r.cartLineId===cartLineId)!==previous)
    throw Error('Request changed. Refresh and check the latest SM decision.');
   if(previous.status==='Pending'){
    Object.assign(previous,{requestedTotal,availableAtRequest:available,shortageQuantity,urgentAt:now,reminderCount:(previous.reminderCount||0)+1});
    s.audit.push({at:now,actor,action:'stock-request-resend',id:previous.id});
    return s;
   }
  }
  if(existing&&existing.variantId===b.variantId&&existing.requestedTotal===requestedTotal&&existing.shortageQuantity===shortageQuantity)return s;
  for(const r of s.stockRequests)if(r.cartId===cartId&&r.cartLineId===cartLineId&&r.createdBy===actor&&['Pending','Approved'].includes(r.status))r.status='Cancelled';
  ref=id('REQ2');s.stockRequests.push({...(previous?{urgentAt:now,reminderCount:1}:{}),id:ref,cartId,cartLineId,variantId:b.variantId,requestedTotal,availableAtRequest:available,shortageQuantity,status:'Pending',createdBy:actor,createdAt:now});
 } else if(action==='stock-request-cancel') {
  if(!b.cartId&&!b.requestId)throw Error('Select a cart or request.');
  for(const r of s.stockRequests)if(r.createdBy===actor&&(b.requestId?r.id===b.requestId:r.cartId===b.cartId)&&['Pending','Approved'].includes(r.status)){r.status='Cancelled';ref=r.id;}
 } else if(action==='stock-request-decision') {
  const ids:unknown[]=b.requestIds===undefined?[b.requestId]:b.requestIds;
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!id))
   throw Error('Select one or more distinct pending requests.');
  if(!['Approved','Rejected'].includes(b.decision))throw Error('Choose Approve or Decline.');
  if(ids.length>1&&b.decision!=='Approved')throw Error('Decline one request at a time.');
  const note=text(b.note,'decision note');
  const byId=new Map(s.stockRequests.map(r=>[r.id,r]));
  const requests=ids.map(id=>{
   const request=byId.get(String(id));
   if(!request||request.status!=='Pending')throw Error('This purchase request is no longer pending.');
   return request;
  });
  for(const request of requests){
   request.status=b.decision;
   request.decidedBy=actor;
   request.decisionAt=now;
   request.note=note;
   s.audit.push({at:now,actor,action,id:request.id});
  }
  return s;
 } else if(action==='order') {
  if(!s.opening)throw Error('Reconcile and post opening stock first (zero stock is allowed).');
  if(!['Purchase','Sales'].includes(b.side))throw Error('Invalid order side.');
  if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>500)throw Error('Add order lines.');
  const lines:OrderLine[]=b.lines.map((r:any)=>{variant(r.variantId);const gstRate=num(r.gstRate??0,'GST rate',true);if(gstRate>100)throw Error('Invalid GST rate.');return {id:id('LINE'),variantId:r.variantId,quantity:num(r.quantity,'quantity'),rate:num(r.rate,'rate',true),gstRate,fulfilled:0,cancelled:0};});
  const approvals:StockRequest[]=[];
  if(b.side==='Purchase'&&b.procurementRequestId){const r=s.stockRequests.find(r=>r.id===b.procurementRequestId&&['Approved','Used'].includes(r.status));if(!r||lines.some(l=>l.variantId!==r.variantId))throw Error('Choose the approved request and its article / MRP.');const planned=s.orders.filter(o=>o.side==='Purchase'&&o.procurementRequestId===r.id).flatMap(o=>o.lines).reduce((n,l)=>n+l.quantity-l.cancelled,0);if(planned+lines.reduce((n,l)=>n+l.quantity,0)>r.shortageQuantity+1e-8)throw Error('Purchase orders already cover this approved request quantity.');}
  if(b.side==='Sales'){
   for(let i=0;i<b.lines.length;i++){const row=b.lines[i];if(!row.stockRequestId)continue;const r=s.stockRequests.find(r=>r.id===row.stockRequestId);if(!r||r.status!=='Approved'||r.createdBy!==actor||r.cartId!==b.cartId||r.cartLineId!==row.cartLineId||r.variantId!==row.variantId||r.requestedTotal!==lines[i].quantity||approvals.some(a=>a.id===r.id))throw Error('Purchase approval does not match this cart line or was already used.');approvals.push(r);}
   for(const v of new Set(lines.map(l=>l.variantId))){const requested=lines.filter(l=>l.variantId===v).reduce((n,l)=>n+l.quantity,0),extra=approvals.filter(r=>r.variantId===v).reduce((n,r)=>n+r.shortageQuantity,0),available=Math.max(0,stockOnHand(s,v)-reservedStock(s,v));if(requested>available+extra+1e-8)throw Error('Insufficient available stock. Request the shortage quantity from SM first. Negative stock is blocked.');}
  }
  ref=id(b.side==='Sales'?'SO2':'PO2');s.orders.push({id:ref,side:b.side,party:text(b.party,'party'),collectorUsername:typeof b.collectorUsername==='string'?b.collectorUsername.trim().toLowerCase():undefined,procurementRequestId:b.side==='Purchase'&&b.procurementRequestId?String(b.procurementRequestId):undefined,createdBy:actor,lines,createdAt:now});
  for(const r of approvals){r.status='Used';r.orderId=ref;}
  if(b.side==='Sales'&&b.cartId)for(const r of s.stockRequests)if(r.createdBy===actor&&r.cartId===b.cartId&&['Pending','Approved'].includes(r.status))r.status='Cancelled';
 } else if(action==='dispatch'||action==='receipt') {
  const o=order(b.orderId),dispatch=action==='dispatch';if(o.side!==(dispatch?'Sales':'Purchase'))throw Error('Incorrect order type.');
  const reference=text(b.reference,dispatch?'dispatch reference':'ERP receipt document number');uniqueReference(`${action}:${reference.toLowerCase()}`);
  if(!Array.isArray(b.lines)||!b.lines.length)throw Error('Enter actual quantities.');
  const seen=new Set<string>();const posted:Movement[]=[];
  for(const r of b.lines){const l=o.lines.find(l=>l.id===r.lineId);if(!l||seen.has(l.id))throw Error('Unknown or duplicate order line.');seen.add(l.id);const q=num(r.quantity,'actual quantity');if(q>l.quantity-l.fulfilled-l.cancelled+1e-8)throw Error('Actual quantity exceeds pending order quantity.');
   let v=variant(l.variantId);if(!dispatch&&r.mrp!==undefined&&money(num(r.mrp,'MRP'))!==v.mrp){const mrp=money(num(r.mrp,'MRP'));const targets=s.variants.filter(t=>t.mrp===mrp&&commonBarcode(t,v));if(targets.length>1)throw Error('Conflicting barcode variants for this MRP.');let target=targets[0];if(!target){target={...v,id:id('VAR'),mrp};s.variants.push(target);}v=target;}
   const rate=dispatch?l.rate:num(r.rate,'actual purchase rate',true);
   if(dispatch&&q>stockOnHand(s,v.id)+1e-8)throw Error('Insufficient physical stock. Dispatch blocked.');
   if(!dispatch)v.purchaseRate=rate;
   l.fulfilled+=q;posted.push(movement(dispatch?'Dispatch':'Receipt',v.id,dispatch?-q:q,rate,reference,o,l));
  }
  // Supplier billing is explicit. A delivery note alone never creates a payable.
  if(!dispatch&&b.supplierInvoice===true){const inv=text(b.invoiceReference,'supplier invoice number');uniqueReference(`bill:Purchase:${inv.toLowerCase()}`);s.bills.push({id:id('PB2'),side:'Purchase',orderId:o.id,movementIds:posted.map(m=>m.id),amount:money(posted.reduce((n,m)=>n+movementValue(m),0)),reference:inv,createdAt:now});}
  ref=reference;
 } else if(action==='bill') {
  const o=order(b.orderId),reference=text(b.reference,'bill number');uniqueReference(`bill:${o.side}:${reference.toLowerCase()}`);
  if(!Array.isArray(b.movementIds)||!b.movementIds.length)throw Error('Select unbilled dispatches or receipts.');
  const used=new Set(s.bills.flatMap(b=>b.movementIds));const seen=new Set<string>();const moves=b.movementIds.map((key:string)=>{const m=s.movements.find(m=>m.id===key&&m.orderId===o.id&&m.kind===(o.side==='Sales'?'Dispatch':'Receipt'));if(!m||used.has(key)||seen.has(key))throw Error('Movement missing or already billed.');seen.add(key);return m;});
  ref=id(o.side==='Sales'?'SB2':'PB2');s.bills.push({id:ref,side:o.side,orderId:o.id,movementIds:moves.map((m:Movement)=>m.id),amount:money(moves.reduce((n:number,m:Movement)=>n+movementValue(m),0)),reference,createdAt:now});
 } else if(action==='cancel') {
  const o=order(b.orderId),l=o.lines.find(l=>l.id===b.lineId);if(!l)throw Error('Order line not found.');const q=num(b.quantity,'cancel quantity');if(q>l.quantity-l.fulfilled-l.cancelled)throw Error('Only pending quantities can be cancelled.');l.cancelled+=q;ref=o.id;
 } else if(action==='payment') {
  const o=order(b.orderId),amount=money(num(b.amount,'amount'));if(!['Payment','Refund'].includes(b.kind))throw Error('Choose payment or refund.');if(b.kind==='Refund'&&amount>orderLedger(s,o).advance)throw Error('Refund exceeds available advance / credit.');
  const reference=text(b.reference,'payment reference');uniqueReference(`payment:${reference.toLowerCase()}`);ref=id('PAY2');s.payments.push({id:ref,orderId:o.id,amount,kind:b.kind,status:b.status==='Submitted'?'Submitted':'Verified',reference,createdAt:now});
 } else if(action==='payment-review') {
  const p=s.payments.find(p=>p.id===b.paymentId);if(!p||p.status!=='Submitted')throw Error('Choose a submitted payment.');if(!['Verified','Rejected'].includes(b.status))throw Error('Choose Verified or Rejected.');p.status=b.status;p.reviewNote=text(b.reviewNote,'review note');ref=p.id;
 } else if(action==='shortage') {
  if(b.decision){const c=s.shortages.find(c=>c.id===b.claimId);if(!c||c.status!=='Reported')throw Error('Select an unresolved shortage.');if(!['Approved','Rejected'].includes(b.decision))throw Error('Invalid decision.');c.status=b.decision;c.decidedBy=actor;c.note=text(b.note,'verification note');ref=c.id;
  }else{const m=s.movements.find(m=>m.id===b.movementId&&m.kind==='Dispatch');if(!m||!m.orderId)throw Error('Select the original dispatch.');const q=num(b.quantity,'short quantity');const claimed=s.shortages.filter(c=>c.movementId===m.id&&c.status!=='Rejected').reduce((n,c)=>n+c.quantity,0);const returned=s.movements.filter(r=>r.kind==='Sales return'&&r.reference===m.id).reduce((n,r)=>n+r.quantity,0);if(q+claimed+returned>Math.abs(m.quantity)+1e-8)throw Error('Shortage and returns exceed dispatched quantity.');ref=id('SHORT2');s.shortages.push({id:ref,movementId:m.id,orderId:m.orderId,quantity:q,reason:text(b.reason,'shortage reason'),status:'Reported',createdBy:actor});}
 } else if(action==='return') {
  const original=s.movements.find(m=>m.id===b.movementId&&['Dispatch','Receipt'].includes(m.kind));if(!original||!original.orderId)throw Error('Select the original dispatch or receipt.');const o=order(original.orderId),sales=original.kind==='Dispatch';
  if(!s.bills.some(b=>b.movementIds.includes(original.id)))throw Error('Bill the original movement before posting its return / credit.');
  const q=num(b.quantity,'return quantity'),kind=sales?'Sales return':'Purchase return';const returned=s.movements.filter(m=>m.kind===kind&&m.reference===original.id).reduce((n,m)=>n+Math.abs(m.quantity),0);const claimed=s.shortages.filter(c=>c.movementId===original.id&&c.status!=='Rejected').reduce((n,c)=>n+c.quantity,0);if(q+returned+claimed>Math.abs(original.quantity)+1e-8)throw Error('Return exceeds original quantity after shortages.');
  if(!sales&&q>stockOnHand(s,original.variantId)-reservedStock(s,original.variantId)+1e-8)throw Error('Purchase return would consume reserved stock or make stock negative.');
  const returnedStock=movement(kind,original.variantId,sales?q:-q,original.rate,original.id,o,o.lines.find(l=>l.id===original.lineId));
  if(sales){
   const condition=b.condition===undefined?'Normal':b.condition;
   if(!['Normal','Damage','Expired'].includes(condition))throw Error('Choose a valid sales return condition.');
   returnedStock.condition=condition;
  }
  ref=original.id;
 } else throw Error('Unknown New version operation.');
 s.audit.push({at:now,actor,action,id:ref});return s;
}
