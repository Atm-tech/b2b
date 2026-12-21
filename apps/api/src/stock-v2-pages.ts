import {randomUUID} from 'node:crypto';
import {validateAdditionalBarcodes,commonBarcode,isSalesTeamManager,type AppUser,type DeliveryTask} from '@aapoorti-b2b/domain';
import {applyStockV2,orderLedger,money,movementValue,type Payment,type StockV2,type Order} from './stock-v2.js';
export type StockOffer={id:string;productSku:string;productName:string;title:string;specialRate:number;targetIds:number[];expiresAt:string;active:boolean;createdAt:string;publisher:string};
export type ReturnHandover={id:string;orderId:string;category:'Normal'|'Expired'|'Damage';status:'Pending SM'|'Approved'|'Rejected'|'Received'|'Discrepancy';ownerId:number;ownerName:string;createdAt:string;note:string;decisionNote?:string;warehouseNote?:string;receivedAt?:string;lines:{lineId:string;movementId:string;variantId:string;quantity:number;rate:number}[]};
const optional=(b:any,keys:string[])=>Object.fromEntries(keys.filter(k=>b?.[k]!==undefined).map(k=>{const value=String(b[k]);if(value.length>2000)throw Error(k+' is too long.');return [k,value];}));
export function returnPending(s:StockV2,movementId:string,excluding?:string){return (s.returnHandovers||[]).filter(r=>r.id!==excluding&&['Pending SM','Approved','Discrepancy'].includes(r.status)).flatMap(r=>r.lines).filter(l=>l.movementId===movementId).reduce((n,l)=>n+l.quantity,0);}
export function returnable(s:StockV2,movementId:string,excluding?:string){const m=s.movements.find(m=>m.id===movementId);return m?Math.max(0,Math.abs(m.quantity)-s.movements.filter(r=>r.kind==='Sales return'&&r.reference===m.id).reduce((n,r)=>n+r.quantity,0)-(s.shortages||[]).filter(c=>c.movementId===m.id&&c.status!=='Rejected').reduce((n,c)=>n+c.quantity,0)-returnPending(s,m.id,excluding)):0;}
function allocateItems(s:StockV2,o:Order,rows:any[],shortSupply=false) {
  const lines:ReturnHandover['lines']=[];
  const seen=new Set<string>();
  for(const row of rows){const line=o.lines.find(l=>l.id===row.linkedOrderLineId);let remaining=Number(row.quantity);if(!line||seen.has(line.id)||!Number.isFinite(remaining)||remaining<=0)throw Error('Choose each item once and enter a positive quantity.');seen.add(line.id);
   for(const m of s.movements.filter(m=>m.kind==='Dispatch'&&m.orderId===o.id&&m.lineId===line.id&&(shortSupply||s.bills.some(b=>b.movementIds.includes(m.id))))){const q=Math.min(remaining,returnable(s,m.id));if(q>0){lines.push({lineId:line.id,movementId:m.id,variantId:m.variantId,quantity:q,rate:m.rate});remaining-=q;}if(remaining<=1e-8)break;}
   if(remaining>1e-8&&shortSupply)throw Error('Short quantity exceeds the available dispatch balance after returns and shortages.');
   if(remaining>1e-8)throw Error('Return quantity exceeds the billed dispatch balance after pending returns and shortages.');
  }
  return lines;
}

// A receipt is not a stock movement. Only verified money opens an item claim.
function collectionBalance(s:StockV2,o:Order){
  const ledger=orderLedger(s,o);
  const billed=new Set(s.bills.filter(b=>b.orderId===o.id).flatMap(b=>b.movementIds));
  // A delivery handover can precede the accounts bill. Never collect on booked quantities.
  const unbilled=s.movements.filter(m=>m.kind==='Dispatch'&&m.orderId===o.id&&!billed.has(m.id));
  const approved=(s.shortages||[]).filter(c=>c.orderId===o.id&&c.status==='Approved');
  const outstanding=unbilled.reduce((sum,m)=>{
    const credit=approved.filter(c=>c.movementId===m.id).reduce((n,c)=>n+movementValue({...m,quantity:c.quantity}),0);
    return sum+movementValue(m)-credit;
  },0);
  // A reported delivery difference changes the collection target, never the posted ledger.
  const heldIds=new Set((s.deliveryTasks||[]).flatMap(t=>t.routeStops.filter(stop=>stop.orderId===o.id).flatMap(stop=>stop.deliveryCheck?.claimIds||[])));
  const held=(s.shortages||[]).filter(c=>c.status==='Reported'&&heldIds.has(c.id)).reduce((n,c)=>{
    const movement=s.movements.find(m=>m.id===c.movementId);
    return n+(movement?movementValue({...movement,quantity:c.quantity}):0);
  },0);
  return money(Math.max(0,ledger.billed+outstanding-ledger.paid-ledger.credits-held));
}

function processCollection(s:StockV2,o:Order,p:Payment,due:number) {
  const d=p.details!;
  const balance=money(due-p.amount);
  if(p.amount<=0||balance<0)throw Error('Enter a positive receipt within the outstanding amount.');
  if(!balance){
    if(d.reason)throw Error('Balance changed. Refresh the order before collecting.');
    return s;
  }
  if(!['Part payment','Short supply','Return','Other'].includes(d.reason))throw Error('Choose why less payment was received.');
  if(d.reason==='Other'&&!d.reasonNote?.trim())throw Error('Explain the payment difference.');
  if(!['Short supply','Return'].includes(d.reason))return s;
  const rows=JSON.parse(d.items||'[]');
  if(!Array.isArray(rows)||!rows.length||rows.length>500)throw Error('Enter affected item quantities.');
  const lines=allocateItems(s,o,rows,d.reason==='Short supply');
  d.itemSummary=rows.map(row=>{
    const line=o.lines.find(l=>l.id===row.linkedOrderLineId)!;
    return (s.variants.find(v=>v.id===line.variantId)?.name||line.variantId)+' x '+Number(row.quantity);
  }).join(', ');
  const credit=money(lines.reduce((sum,line)=>sum+movementValue({...s.movements.find(m=>m.id===line.movementId)!,quantity:line.quantity}),0));
  if(credit>balance)throw Error('Item value exceeds the unpaid balance. Check quantities and amount.');
  d.claimValue=credit.toFixed(2);
  if(p.status!=='Verified')return s;
  const note=[d.reason,p.reference,d.reasonNote].filter(Boolean).join(' - ');
  if(d.reason==='Return'){
    const id='RET2-'+randomUUID();
    d.returnId=id;
    s.returnHandovers!.push({id,orderId:o.id,ownerId:p.createdBy!,ownerName:d.collectedBy,category:d.condition==='Damage'?'Damage':d.condition==='Expired'?'Expired':'Normal',status:'Pending SM',note,createdAt:new Date().toISOString(),lines});
  }else{
    const ids:string[]=[];
    for(const line of lines){
      s=applyStockV2(s,'shortage',{movementId:line.movementId,quantity:line.quantity,reason:note},p.createdBy!);
      ids.push(s.shortages!.at(-1)!.id);
    }
    s.payments.find(x=>x.id===p.id)!.details!.shortageIds=ids.join(',');
  }
  return s;
}
export function applyStockV2Page(source:StockV2,action:string,b:any,u:AppUser):StockV2{
 const now=new Date().toISOString();let s=structuredClone(source);s.returnHandovers||=[];
 const findOrder=(id:string)=>{const o=s.orders.find(o=>o.id===id);if(!o)throw Error('Order not found in New version.');return o;};
 if(['dispatch','order-update','cancel'].includes(action)){
  const order=s.orders.find(o=>o.id===b.orderId);
  if(order?.side==='Sales'&&s.dockets?.some(d=>d.status!=='Delivered'&&order.lines.some(l=>l.id===d.salesOrderId)&&s.deliveryTasks?.some(t=>t.id===d.consignmentId&&t.consignmentId===d.consignmentId)))throw Error('This SO is assigned. Confirm the whole bundle at handover.');
 }
 if(action==='workspace-note'){if(typeof b.note!=='string'||!b.note.trim()||b.note.length>2000||!['Purchase Order','Receipt','Sales Order','Payment','Delivery','Inventory','Party'].includes(b.entityType)||!['Restricted','Operational','Management'].includes(b.visibility))throw Error('Choose a valid entity, visibility and note.');const linked=s.orders.find(o=>o.id===b.entityId||o.lines.some(l=>l.id===b.entityId));if(['Sales Order','Purchase Order'].includes(b.entityType)&&!linked)throw Error('Choose a New-version order.');s.notes||=[];s.notes.push({id:randomUUID(),entityType:b.entityType,entityId:String(b.entityId).slice(0,300),note:b.note,visibility:b.visibility,createdBy:u.fullName,createdAt:now});return s;}
 if(action==='variant'||action==='catalog-import'){s=applyStockV2(s,action,b,u.id);if(action==='variant')s.variants.at(-1)!.details=optional(b,['brand','division','department','section','category','subCategory','unit','defaultWeightKg','defaultGstRate','defaultTaxMode','isSeasonal','offerLabel','offerPrice','toleranceKg','tolerancePercent']);return s;}
 if(action==='variant-update'||action==='variant-delete'){const v=s.variants.find(v=>v.id===b.variantId);if(!v)throw Error('Article not found.');if(action==='variant-delete'){if(s.movements.some(m=>m.variantId===v.id)||s.orders.some(o=>o.lines.some(l=>l.variantId===v.id)))throw Error('An article with stock history cannot be deleted.');s.variants=s.variants.filter(x=>x.id!==v.id);}else{const additionalBarcodes=validateAdditionalBarcodes(v.barcode,b.additionalBarcodes===undefined?v.additionalBarcodes:b.additionalBarcodes);if(s.variants.some(x=>x.id!==v.id&&x.mrp===Number(b.mrp??v.mrp)&&commonBarcode(x,{barcode:v.barcode,additionalBarcodes})))throw Error('This Barcode + MRP already exists.');if(b.additionalBarcodes!==undefined)v.additionalBarcodes=additionalBarcodes;if(b.mrp!==undefined&&Number(b.mrp)!==v.mrp){const mrp=Number(b.mrp);if(!Number.isFinite(mrp)||mrp<=0||s.variants.some(x=>x.id!==v.id&&x.barcode===v.barcode&&x.mrp===mrp))throw Error('Choose a unique positive barcode/MRP variant.');if(s.movements.some(m=>m.variantId===v.id)||s.orders.some(o=>o.lines.some(l=>l.variantId===v.id)))throw Error('This MRP variant has stock history. Add the new MRP as a separate variant.');v.mrp=mrp;}if(b.name!==undefined)v.name=String(b.name).trim().slice(0,300);if(b.sellingRate!==undefined){const rate=Number(b.sellingRate);if(!Number.isFinite(rate)||rate<0)throw Error('Enter a valid selling rate.');v.sellingRate=rate;}v.details={...v.details,...optional(b,['brand','division','department','section','category','subCategory','unit','defaultWeightKg','defaultGstRate','defaultTaxMode','isSeasonal','offerLabel','offerPrice','toleranceKg','tolerancePercent'])};}return s;}
 if(action==='special-price'||action==='special-price-stop'){s.specialPrices||=[];if(action==='special-price-stop'){const offer=s.specialPrices.find(p=>p.id===b.offerId);if(!offer)throw Error('Offer not found.');offer.active=false;}else{const v=s.variants.find(v=>v.id===b.productSku),rate=Number(b.specialRate);if(!v||typeof b.title!=='string'||!b.title.trim()||b.title.length>160||!Number.isFinite(rate)||rate<=0||!Number.isFinite(Date.parse(b.expiresAt))||Date.parse(b.expiresAt)<=Date.now()||!Array.isArray(b.targetIds)||b.targetIds.some((id:any)=>!Number.isSafeInteger(id)))throw Error('Choose a product, positive rate, audience and future validity.');s.specialPrices.push({id:randomUUID(),productSku:v.id,productName:v.name,title:b.title.trim(),specialRate:rate,targetIds:[...new Set<number>(b.targetIds)],expiresAt:b.expiresAt,active:true,createdAt:now,publisher:u.username});}s.audit.push({at:now,actor:u.id,action,id:b.offerId||b.productSku});return s;}
 if(['payment-update','payment-review'].includes(action)&&b.referenceNumber){
   const cheque=s.payments.find(p=>p.id===b.paymentId&&p.details?.chequeApprovalId);
   if(cheque&&String(b.referenceNumber).trim()!==cheque.reference)throw Error('Reject and re-enter a cheque to change its number.');
 }
 if(action==='payment-review'&&b.referenceNumber){const p=s.payments.find(p=>p.id===b.paymentId);if(p){if(s.payments.some(other=>other.id!==p.id&&other.reference===String(b.referenceNumber).slice(0,300)))throw Error('This payment reference is already recorded.');p.reference=String(b.referenceNumber).slice(0,300);p.details={...p.details,...optional(b,['proofName'])};}}
 if(action==='cheque-request'||action==='cheque-decision'){
   const requests=s.chequeRequests||=[];
   if(action==='cheque-request'){
     const o=findOrder(b.orderId);
     const due=collectionBalance(s,o);
     if(o.side!=='Sales'||due<=0)throw Error('Choose a dispatched SO with an outstanding balance.');
     if(s.payments.some(p=>p.orderId===o.id&&p.status==='Submitted'))throw Error('Review the previous receipt first.');
     if(requests.some(r=>r.orderId===o.id&&r.requesterId===u.id&&['Pending','Approved'].includes(r.status)))throw Error('A cheque request already exists. Refresh the status.');
     requests.push({id:randomUUID(),orderId:o.id,requesterId:u.id,requester:u.fullName,limit:due,createdAt:now,status:'Pending'});
   }else{
     if(!isSalesTeamManager(u))throw Error('Only SM can decide cheque requests.');
     const r=requests.find(x=>x.id===b.requestId);
     if(!r||r.status!=='Pending'||!['Approved','Rejected'].includes(b.decision))throw Error('Choose a pending cheque request.');
     if(b.decision==='Approved'&&!collectionBalance(s,findOrder(r.orderId)))throw Error('This bill has been settled.');
     r.status=b.decision;r.decidedBy=u.id;r.decidedAt=now;
   }
   s.audit.push({at:now,actor:u.id,action,id:action==='cheque-request'?requests.at(-1)!.id:b.requestId});
   return s;
 }
 if(action==='payment'){
   const o=findOrder(b.orderId);
   s=applyStockV2(s,action,b,u.id);
   const p=s.payments.at(-1)!;
   p.createdBy=u.id;
   p.details=optional(b,['mode','cashTiming','proofName','verificationNote','voucherNumber','utrNumber','operationDate']);
   if(o.side!=='Sales'||p.kind!=='Payment')return s;
   const due=collectionBalance(source,o);
   if(p.details.mode==='Cheque'){
     const approval=s.chequeRequests?.find(r=>r.orderId===o.id&&r.requesterId===u.id&&r.status==='Approved');
     if(!approval||p.amount>approval.limit||!due)throw Error('SM approval is required for this SO and collector before cheque collection.');
     const number=String(b.referenceNumber||'').trim();
     if(!number||number!==p.reference)throw Error('Enter the cheque number as the receipt reference.');
     approval.status='Used';approval.paymentId=p.id;
     p.details.chequeApprovalId=approval.id;
   }
   if(!due&&!b.collection&&!orderLedger(source,o).billed&&!source.movements.some(m=>m.orderId===o.id&&m.kind==='Dispatch'))return s; // Separate advance payment flow.
   const submitted=source.payments.filter(x=>x.orderId===o.id&&x.status==='Submitted'&&x.kind==='Payment').reduce((n,x)=>n+x.amount,0);
   if(submitted>0)throw Error('Verify or reject the previous receipt before adding another.');
   p.details={...p.details,...optional(b.collection,['reason','reasonNote','condition']),items:JSON.stringify(b.collection?.items||[]),collectedBy:u.fullName,collection:'yes'};
   const updated=processCollection(s,o,p,due);
   if(b.deliveryTaskId){
     const task=updated.deliveryTasks?.find(t=>t.id===b.deliveryTaskId&&t.assignedTo===u.username&&t.status==='Handed Over');
     const stop=task?.routeStops.find(x=>x.orderId===o.id);
     if(!stop?.deliveryCheck||stop.picked||!stop.paymentRequired||p.amount>stop.amountToPay||p.details.reason==='Short supply')throw Error('Refresh the checked delivery before collecting.');
     stop.collectionStatus='Collected';
     stop.collectionMode=p.details.mode as typeof stop.collectionMode;
     stop.collectionAmount=p.amount;
     stop.collectionReference=p.reference;
     stop.collectionProofName=p.details.proofName;
     stop.paid=stop.picked=true;
   }
   return updated;
 }
 if(action==='payment-review'&&b.status==='Verified'){
   const pending=s.payments.find(x=>x.id===b.paymentId);
   if(pending?.details?.collection==='yes'){
     const o=findOrder(pending.orderId);
     const updated=applyStockV2(s,action,b,u.id);
     return processCollection(updated,o,updated.payments.find(x=>x.id===pending.id)!,collectionBalance(s,o));
   }
 }
 if(action==='order'){
  if(b.side==='Sales'&&b.details?.deliveryMode!=='Self Collection')b={...b,collectorUsername:undefined};
  for(const line of b.lines||[])if(line.specialPriceId){const offer=s.specialPrices?.find(o=>o.id===line.specialPriceId&&o.active&&Date.parse(o.expiresAt)>Date.now()&&o.productSku===line.variantId&&(!o.targetIds.length||o.targetIds.includes(u.id)));if(!offer||Math.abs(Number(line.rate)-offer.specialRate)>0.00001)throw Error('The special price changed or does not apply to this cart. Refresh it.');}
  s=applyStockV2(s,action,b,u.id);const o=s.orders.at(-1)!;o.details=optional(b.details,['partyId','billingType','paymentMode','cashTiming','deliveryMode','note','operationDate','locationAddress','locationCity']);
  o.lines.forEach((l,i)=>{l.details=optional(b.lines[i].details,['rate','cdTodRate','cdAmount','todAmount','taxMode','mrp']);});
  if(b.advancePayment){const a=b.advancePayment;if(o.side==='Sales'&&a.mode==='Cheque')throw Error('Use Payments after billing for SM-approved cheques.');s=applyStockV2(s,'payment',{orderId:o.id,kind:'Payment',amount:a.amount,reference:a.referenceNumber||randomUUID(),status:[u.role,...u.roles].some(r=>['Admin','Accounts'].includes(r))?'Verified':'Submitted'},u.id);const p=s.payments.at(-1)!;p.createdBy=u.id;p.details=optional(a,['mode','cashTiming','proofName','verificationNote','voucherNumber','utrNumber']);}
  return s;
 }
 if(action==='order-update'){
  const o=findOrder(b.orderId);if(s.movements.some(m=>m.orderId===o.id)||s.bills.some(b=>b.orderId===o.id))throw Error('This SO/PO has already moved stock. Only its pending balance can be cancelled.');
  if(b.status==='Cancelled'){for(const l of o.lines)l.cancelled=l.quantity;}
  else{const input={...b,side:o.side,party:o.party,collectorUsername:o.collectorUsername};s.orders=s.orders.filter(x=>x.id!==o.id);const replacement=applyStockV2(s,'order',input,o.createdBy);const next=replacement.orders.at(-1)!;next.id=o.id;next.orderNumber=o.orderNumber;if(replacement.audit.length)replacement.audit[replacement.audit.length-1].id=o.id;next.createdAt=o.createdAt;next.createdBy=o.createdBy;next.details={...o.details,...optional(b,['paymentMode','cashTiming','deliveryMode','note'])};next.lines.forEach((l,i)=>{const original=o.lines.find(x=>x.id===b.lines[i].id);if(original)l.id=original.id;l.details=optional(b.lines[i].details,['rate','cdTodRate','cdAmount','todAmount','taxMode','mrp']);});s=replacement;}
 }else if(action==='order-note'){const o=findOrder(b.orderId);o.details={...o.details,note:((o.details?.note||'')+'\n'+String(b.note||'')).trim().slice(-2000)};
 }else if(action==='collector'){
  if(!isSalesTeamManager(u)&&![u.role,...u.roles].includes('Admin'))throw Error('Ask SM to change the delivery and collection tag.');
  const o=findOrder(b.orderId),collector=String(b.collectorUsername||'').trim().toLowerCase();
  if(o.side!=='Sales'||!collector)throw Error('Choose a sales order and an active collector.');
  if(o.details?.deliveryMode!=='Self Collection'&&!o.collectorUsername)throw Error('Tag the Wishmaster on the bundle first.');
  o.collectorUsername=collector;
 }else if(action==='purchase-return'){
  const o=findOrder(b.orderId);if(o.side!=='Purchase'||!Array.isArray(b.lines)||!b.lines.length)throw Error('Choose the original PO and returned items.');for(const line of b.lines){const original=o.lines.find(l=>l.id===line.linkedOrderLineId||!line.linkedOrderLineId&&l.variantId===line.productSku);let pending=Number(line.quantity);if(!original||!Number.isFinite(pending)||pending<=0)throw Error('Choose an original purchase line and positive quantity.');for(const m of s.movements.filter(m=>m.kind==='Receipt'&&m.lineId===original.id&&s.bills.some(b=>b.movementIds.includes(m.id)))){const returned=s.movements.filter(r=>r.kind==='Purchase return'&&r.reference===m.id).reduce((n,r)=>n+Math.abs(r.quantity),0);const q=Math.min(pending,Math.abs(m.quantity)-returned);if(q>0){s=applyStockV2(s,'return',{movementId:m.id,quantity:q},u.id);pending-=q;}if(pending<=1e-8)break;}if(pending>1e-8)throw Error('Return exceeds the confirmed, billed receipt balance.');}
 }else if(action==='return-request'){
  const o=findOrder(b.linkedOrderId);if(o.side!=='Sales'||!Array.isArray(b.lines)||!b.lines.length||b.lines.length>500)throw Error('Choose a sales order and its return items.');
  if(!['Normal','Expired','Damage'].includes(b.category))throw Error('Choose the return condition.');
  const handover:ReturnHandover={id:'RET2-'+randomUUID(),orderId:o.id,ownerId:u.id,ownerName:u.fullName,category:b.category,status:'Pending SM',note:String(b.note||'').slice(0,2000),createdAt:now,lines:[]};handover.lines=allocateItems(s,o,b.lines);s.returnHandovers!.push(handover);
 }else if(['return-decision','return-discrepancy','return-receive'].includes(action)){
  const r=s.returnHandovers!.find(r=>r.id===b.returnId);if(!r)throw Error('Return handover not found.');
  if(action==='return-decision'){if(!['Pending SM','Discrepancy'].includes(r.status)||!['Approved','Rejected'].includes(b.decision)||r.status==='Discrepancy'&&b.decision!=='Rejected')throw Error('Refresh the current return decision.');if(b.decision==='Rejected'&&!String(b.note||'').trim())throw Error('Enter a rejection note.');r.status=b.decision;r.decisionNote=String(b.note||'').slice(0,2000);}
  else{if(r.status!=='Approved')throw Error('Only an SM-approved return may be inspected.');r.warehouseNote=String(b.note||'').slice(0,2000);
   if(action==='return-discrepancy'){if(!r.warehouseNote.trim())throw Error('Explain the inspection mismatch.');r.status='Discrepancy';}
   else{if(b.inspected!==true||!Array.isArray(b.lines))throw Error('Confirm the physical quantities and condition.');const totals=new Map<string,number>();for(const l of r.lines)totals.set(l.lineId,(totals.get(l.lineId)||0)+l.quantity);if(b.lines.length!==totals.size||new Set(b.lines.map((l:any)=>l.linkedOrderLineId)).size!==b.lines.length||b.lines.some((l:any)=>!totals.has(l.linkedOrderLineId)||!Number.isFinite(Number(l.quantity))||Math.abs(Number(l.quantity)-totals.get(l.linkedOrderLineId)!)>1e-8))throw Error('Checked quantities must match the approved return. Flag a mismatch if they differ.');
    r.status='Received';r.receivedAt=now;for(const line of r.lines){if(line.quantity>returnable(s,line.movementId,r.id)+1e-8)throw Error('Return balance changed. Refresh and review.');s=applyStockV2(s,'return',{movementId:line.movementId,quantity:line.quantity,condition:r.category},u.id);}
   }
  }
 }else if(action==='party-advance'){
  const amount=Number(b.amount);if(!Number.isFinite(amount)||amount<=0||!String(b.supplierId||'').trim())throw Error('Choose a supplier and positive advance amount.');const reference=String(b.referenceNumber||b.utrNumber||b.voucherNumber||randomUUID()).trim();if(s.payments.some(p=>p.reference.toLowerCase()===reference.toLowerCase()))throw Error('Payment reference already exists.');s.payments.push({id:'PAY2-'+randomUUID(),orderId:'',kind:'Payment',amount:money(amount),status:'Verified',reference,createdAt:now,createdBy:u.id,details:{...optional(b,['mode','cashTiming','proofName','verificationNote','voucherNumber','utrNumber','supplierId']),paymentKind:'Advance'}});
 }else if(action==='order-ready'){
  const o=findOrder(b.orderId);o.details={...o.details,warehouseStatus:'Ready for Dispatch'};
 }else if(action==='docket-create'){
  if(!Array.isArray(b.orderIds)||!b.orderIds.length)throw Error('Choose sales orders.');s.dockets||=[];for(const id of b.orderIds){const o=findOrder(id);if(o.side!=='Sales')throw Error('Choose sales orders.');o.details={...o.details,warehouseStatus:'Ready for Dispatch'};for(const l of o.lines){if(l.quantity<=l.fulfilled+l.cancelled||s.dockets.some(d=>d.salesOrderId===l.id&&!['Delivered'].includes(d.status)))continue;s.dockets.push({id:'DCK2-'+randomUUID(),salesOrderId:l.id,shopId:o.details?.partyId||'',shopName:o.party,productSku:l.variantId,warehouseId:String(b.warehouseId||''),quantity:l.quantity-l.fulfilled-l.cancelled,weightKg:0,containerWeightKg:0,status:'Ready',createdAt:now});}}
  s.workClaims=s.workClaims?.filter(c=>!b.orderIds.includes(c.orderId));
 }else if(action==='consignment'||action==='bundle-add'||action==='bundle-tag'||action==='bundle-handover'){
  const creating=action==='consignment';
  const bundle=s.consignments?.find(c=>c.id===b.consignmentId);
  if(!creating&&(!bundle||bundle.warehouseId!==b.warehouseId))throw Error('Choose a bundle in this warehouse.');
  const adding=action==='bundle-add';
  if(adding&&(!Array.isArray(b.docketIds)||!b.docketIds.length||!['Ready','Pending Pickup'].includes(bundle!.status)))throw Error('Choose picked SOs and a bundle before pickup.');
  const ids:string[]=creating?b.docketIds:adding?[...bundle!.docketIds,...b.docketIds]:bundle!.docketIds;
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error('Select picked SOs only once.');
  const incoming=new Set<string>(adding?b.docketIds:[]);
  const picks=ids.map(id=>{
   const d=s.dockets?.find(x=>x.id===id);
   if(!d||d.warehouseId!==b.warehouseId||((creating||incoming.has(id))?(d.consignmentId||d.status!=='Ready'):d.consignmentId!==bundle!.id))throw Error('This SO is unavailable or already bundled.');
   return d;
  });
  const orders=[...new Set(picks.map(d=>s.orders.find(o=>o.lines.some(l=>l.id===d.salesOrderId))))].map(o=>{
   if(!o||o.side!=='Sales'||o.details?.deliveryMode==='Self Collection')throw Error('Select delivery SOs only.');
   const lines=o.lines.filter(l=>l.quantity>l.cancelled+l.fulfilled);
   const selected=picks.filter(d=>o.lines.some(l=>l.id===d.salesOrderId));
   if(!lines.length||lines.length!==selected.length||lines.some(l=>!selected.some(d=>d.salesOrderId===l.id&&d.productSku===l.variantId&&Math.abs(d.quantity-(l.quantity-l.cancelled-l.fulfilled))<1e-8)))throw Error('Review the picked quantities for every SO before proceeding.');
   return o;
  });
  const linked=orders.map(o=>o.id);
  const tasks=s.deliveryTasks?.filter(t=>t.side==='Sales'&&t.mode==='Delivery'&&(t.consignmentId&&t.consignmentId===bundle?.id||t.linkedOrderIds.some(id=>linked.includes(id))))||[];
  const existing=adding?tasks.find(t=>t.consignmentId===bundle!.id):undefined;
  const additions=orders.filter(o=>picks.some(d=>incoming.has(d.id)&&o.lines.some(l=>l.id===d.salesOrderId)));
  if(adding){
    if(bundle!.status==='Pending Pickup'){
      const original=linked.filter(id=>!additions.some(o=>o.id===id));
      if(!existing||tasks.length!==1||existing.status!=='Planned'||existing.assignedTo!==bundle!.assignedTo||
         original.length!==existing.linkedOrderIds.length||!original.every(id=>existing.linkedOrderIds.includes(id)&&existing.routeStops.some(stop=>stop.orderId===id)))
        throw Error('This assignment changed or was picked up. Refresh the bundle.');
    }else if(tasks.length||bundle!.assignedTo)throw Error('Review the delivery assignment.');
    bundle!.docketIds=ids;
    bundle!.totalWeightKg=picks.reduce((n,d)=>n+d.weightKg,0);
    for(const d of picks)if(incoming.has(d.id))d.consignmentId=bundle!.id;
    if(!existing){
      s.audit.push({at:now,actor:u.id,action,id:bundle!.id});
      return s;
    }
  }
  if(!adding&&action!=='bundle-handover'&&tasks.length)throw Error('This bundle already has a delivery assignment.');
  if(creating){
   const id='DCO2-'+randomUUID();
   for(const d of picks)d.consignmentId=id;
   (s.consignments||=[]).push({id,docketIds:ids,warehouseId:b.warehouseId,assignedTo:'',totalWeightKg:picks.reduce((n,d)=>n+d.weightKg,0),status:'Ready',createdBy:u.fullName,createdAt:now});
   s.audit.push({at:now,actor:u.id,action,id});return s;
  }
  if(action==='bundle-tag'||adding){
   const agent=adding?existing!.assignedTo:String(b.assignedTo||'').trim().toLowerCase();
   if(!agent||(!adding&&bundle!.status!=='Ready'))throw Error('Select a Wishmaster for an unassigned bundle.');
   const stops:DeliveryTask['routeStops']=(adding?additions:orders).map(o=>{
    const lines=o.lines.filter(l=>l.quantity>l.cancelled+l.fulfilled);
    const ledger=orderLedger(s,o);
    const due=money(Math.max(0,lines.reduce((n,l)=>n+(l.quantity-l.cancelled-l.fulfilled)*l.rate*(1+l.gstRate/100),0)-ledger.advance));
    const collect=due>0&&(o.details?.paymentMode==='Cheque'||((o.details?.paymentMode||'Cash')==='Cash'&&o.details?.cashTiming==='At Delivery'));
    const customer=b.customers?.[o.id];
    return {orderId:o.id,supplierId:o.details?.partyId,supplierName:o.party,warehouseId:b.warehouseId,warehouseName:b.warehouseId,
     productSummary:lines.map(l=>(s.variants.find(v=>v.id===l.variantId)?.name||l.variantId)+' x '+(l.quantity-l.cancelled-l.fulfilled)).join(', '),
     paymentMode:(o.details?.paymentMode||'Cash') as DeliveryTask['routeStops'][number]['paymentMode'],cashTiming:o.details?.cashTiming as DeliveryTask['routeStops'][number]['cashTiming'],
     locationLabel:customer?.address||o.party,latitude:customer?.latitude,longitude:customer?.longitude,
     amountToPay:collect?due:0,paymentRequired:collect,reached:false,checked:false,paid:due<=0,picked:false};
   });
   for(const order of adding?additions:orders)order.collectorUsername=agent;
   if(existing){
     for(const d of picks)if(incoming.has(d.id))d.status='Tagged';
     existing.linkedOrderIds.push(...additions.map(o=>o.id));
     existing.routeStops.push(...stops);
     existing.routeHint=existing.routeStops.map(stop=>stop.locationLabel).join(' -> ');
     existing.to=existing.routeStops.map(stop=>stop.supplierName).join(', ');
     existing.cashCollectionRequired=existing.routeStops.some(stop=>stop.paymentRequired);
     existing.paymentAction=existing.cashCollectionRequired?'Collect Payment':'None';
     existing.lastActionAt=now;
     s.audit.push({at:now,actor:u.id,action,id:bundle!.id});
     return s;
   }
   bundle!.assignedTo=agent;bundle!.status='Pending Pickup';
   for(const d of picks)d.status='Tagged';
   const cash=stops.some(stop=>stop.paymentRequired);
   (s.deliveryTasks||=[]).push({id:bundle!.id,consignmentId:bundle!.id,side:'Sales',mode:'Delivery',transportType:'Internal',assignedTo:agent,linkedOrderIds:linked,linkedOrderId:linked[0],from:b.warehouseId,to:orders.map(o=>o.party).join(', '),routeStops:stops,routeHint:stops.map(st=>st.locationLabel).join(' -> '),cashCollectionRequired:cash,cashHandoverMarked:false,paymentAction:cash?'Collect Payment':'None',status:'Planned',createdAt:now});
  }else{
   const task=tasks.find(t=>t.consignmentId===bundle!.id);
   if(!task||tasks.length!==1||task.linkedOrderIds.length!==linked.length||!linked.every(id=>task.linkedOrderIds.includes(id))||!['Planned','Picked'].includes(task.status)||task.assignedTo!==b.assignedTo)throw Error('Review the current assignment before handover.');
   for(const o of orders){
    if(s.workClaims?.some(c=>c.orderId===o.id&&c.actorId!==u.id))throw Error('Another staff member is handling this SO.');
    const lines=picks.filter(d=>o.lines.some(l=>l.id===d.salesOrderId)).map(d=>({lineId:d.salesOrderId,quantity:d.quantity}));
    s=applyStockV2(s,'dispatch',{orderId:o.id,reference:bundle!.id+'/'+o.id,lines},u.id);
   }
   s.workClaims=s.workClaims?.filter(c=>!linked.includes(c.orderId));
   const live=s.deliveryTasks!.find(t=>t.id===task.id)!;
   live.status='Handed Over';live.lastActionAt=now;
   live.routeStops.forEach(stop=>stop.warehouseReached=true);
   s.consignments!.find(c=>c.id===bundle!.id)!.status='Out for Delivery';
   for(const d of s.dockets!)if(d.consignmentId===bundle!.id)d.status='Out for Delivery';
  }
  s.audit.push({at:now,actor:u.id,action,id:bundle!.id});return s;
 }else if(action==='delivery-merge'){
  const tasks=(b.taskIds||[]).map((id:string)=>s.deliveryTasks?.find(t=>t.id===id));if(tasks.length<2||tasks.some((t:any)=>!t||t.id===t.consignmentId||t.status!=='Planned'||t.assignedTo!==tasks[0].assignedTo||t.side!==tasks[0].side))throw Error('Only planned jobs for the same staff member and side can be combined.');const combined={...tasks[0],id:'TASK2-'+randomUUID(),linkedOrderIds:[...new Set<string>(tasks.flatMap((t:any)=>t.linkedOrderIds))],routeStops:tasks.flatMap((t:any)=>t.routeStops),createdAt:now};combined.linkedOrderId=combined.linkedOrderIds[0];for(const t of tasks){t.status='Handed Over';t.routeHint=(t.routeHint||'')+' / Merged into '+combined.id;}s.deliveryTasks!.push(combined);
 }else if(action==='delivery-task'){
  if(!['Sales','Purchase'].includes(b.side)||typeof b.assignedTo!=='string'||!b.assignedTo.trim())throw Error('Choose the order side and assigned staff member.');const linked=Array.isArray(b.linkedOrderIds)&&b.linkedOrderIds.length?b.linkedOrderIds:[b.linkedOrderId].filter(Boolean);if(!linked.length||linked.some((id:string)=>!s.orders.some(o=>o.id===id&&o.side===b.side)&&!s.payments.some(p=>p.id===id)))throw Error('Choose New-version orders or an advance payment for this task.');const task:DeliveryTask={consignmentId:b.consignmentId||undefined,id:'TASK2-'+randomUUID(),side:b.side,linkedOrderId:linked[0],linkedOrderIds:linked,mode:b.mode||'Delivery',transportType:b.transportType||'Internal',assignedTo:b.assignedTo.trim().toLowerCase(),from:String(b.from||''),to:String(b.to||''),routeHint:String(b.routeHint||''),routeStops:Array.isArray(b.routeStops)?b.routeStops:[],paymentAction:b.paymentAction||'None',cashCollectionRequired:Boolean(b.cashCollectionRequired),cashHandoverMarked:false,status:'Planned',createdAt:now};s.deliveryTasks||=[];s.deliveryTasks.push(task);
 }else if(action==='delivery-check'){
  const task=s.deliveryTasks?.find(t=>t.id===b.taskId&&t.side==='Sales'&&t.id===t.consignmentId);
  if(!task||task.assignedTo.toLowerCase()!==u.username.toLowerCase()||task.status!=='Handed Over')throw Error('Choose your active bundle after handover.');
  const stop=task.routeStops.find(x=>x.orderId===b.orderId);
  if(!stop||stop.deliveryExceptionId||stop.deliveryCheck||stop.picked||stop.delivered)throw Error('Check the current delivery stop and refresh.');
  if(typeof b.proof!=='string'||!b.proof.trim()||b.proof.length>500)throw Error('Add a delivery photo.');
  const moves=s.movements.filter(m=>m.kind==='Dispatch'&&m.orderId===stop.orderId&&m.reference===task.id+'/'+stop.orderId);
  if(!moves.length||!Array.isArray(b.items)||b.items.length!==moves.length)throw Error('Check every dispatched item.');
  const seen=new Set<string>(),claimIds:string[]=[];
  let dispatched=0,short=0,value=0;
  const balance=collectionBalance(s,findOrder(stop.orderId));
  for(const item of b.items){
    const m=moves.find(row=>row.id===item.movementId);
    const q=item.short;
    if(!m||seen.has(m.id)||!Number.isInteger(q)||q<0||q>returnable(s,m.id)||Math.abs(m.quantity)!==item.dispatched)throw Error('Review missing pieces against the dispatched quantity.');
    seen.add(m.id);
    dispatched+=Math.abs(m.quantity);
    if(!q)continue;
    short+=q;
    value=money(value+movementValue({...m,quantity:q}));
    s=applyStockV2(s,'shortage',{movementId:m.id,quantity:q,reason:'Short supply on delivery / '+stop.supplierName+' / '+task.id},u.id);
    claimIds.push(s.shortages!.at(-1)!.id);
  }
  const live=s.deliveryTasks!.find(t=>t.id===task.id)!;
  const checked=live.routeStops.find(x=>x.orderId===stop.orderId)!;
  const collect=stop.paymentRequired&&short<dispatched?money(Math.max(0,Math.min(balance,stop.amountToPay)-value)):0;
  if(collect!==b.collect)throw Error('The collection amount changed. Refresh before confirming.');
  checked.deliveryCheck={dispatched,short,value,claimIds};
  checked.deliveryProofName=b.proof.trim();
  checked.reached=checked.checked=true;
  checked.delivered=short<dispatched;
  checked.amountToPay=collect;
  checked.paymentRequired=collect>0;
  checked.picked=!checked.paymentRequired;
  live.lastActionAt=now;
 }else if(action==='delivery-update'){
  const task=s.deliveryTasks?.find(t=>t.id===b.taskId);if(!task)throw Error('Delivery task not found.');if(task.consignmentId&&task.id===task.consignmentId){
   if(b.assignedTo!==undefined&&b.assignedTo!==task.assignedTo)throw Error('Review the bundle assignment.');
   if(!({Planned:['Picked'],Picked:['Picked'],'Handed Over':['Handed Over','Delivered'],Delivered:[]} as Record<string,string[]>)[task.status]?.includes(b.status))throw Error('Confirm bundle handover at the warehouse first.');
   if(b.status==='Delivered'){
    const bundle=s.consignments?.find(c=>c.id===task.consignmentId);
    if(bundle)bundle.status='Delivered';
    for(const d of s.dockets||[])if(d.consignmentId===task.consignmentId)d.status='Delivered';
   }
  }
  if(task.side==='Sales'&&b.routeStops){
    if(task.id===task.consignmentId&&(b.routeStops.length!==task.routeStops.length||task.routeStops.some(stop=>!b.routeStops.some((x:any)=>x.orderId===stop.orderId))))throw Error('Bundle contents changed. Refresh before pickup.');
    for(const stop of b.routeStops){
      const current=task.routeStops.find(x=>x.orderId===stop.orderId);
      if(current?.deliveryCheck){
        if(!stop.deliveryCheck)throw Error('Delivery quantities changed. Refresh the route.');
        stop.deliveryCheck=current.deliveryCheck;
        stop.amountToPay=current.amountToPay;
        stop.paymentRequired=current.paymentRequired;
        stop.delivered=current.delivered;
        stop.deliveryProofName=current.deliveryProofName;
      }else delete stop.deliveryCheck;
    }
    for(const stop of b.routeStops)if(stop.collectionMode==='Cheque'){
      const receipt=s.payments.find(p=>p.orderId===stop.orderId&&p.details?.chequeApprovalId&&p.status!=='Rejected'&&p.reference===stop.collectionReference&&p.amount===Number(stop.collectionAmount));
      if(!receipt||!task.routeStops.some(x=>x.orderId===stop.orderId))throw Error('Record an SM-approved cheque for this stop first.');
    }
  }
  if(b.expectedStatus&&b.expectedStatus!==task.status)throw Error('DCO status changed. Refresh before handover.');if(b.expectedStatus&&b.status==='Handed Over'&&task.side==='Sales'&&s.orders.some(o=>[task.linkedOrderId,...task.linkedOrderIds||[]].includes(o.id)&&o.lines.some(l=>l.quantity>l.fulfilled+l.cancelled)))throw Error('Record actual dispatch for every bill in this DCO before handover.');if(!['Planned','Picked','Handed Over','Delivered'].includes(b.status))throw Error('Choose a valid delivery status.');if(b.assignedTo!==undefined&&String(b.assignedTo).trim().toLowerCase()!==task.assignedTo){if(![u.role,...u.roles||[]].some(r=>['Admin','Warehouse Manager','Delivery Manager'].includes(r)))throw Error('Only warehouse or delivery management can reassign this DCO.');if(!String(b.assignedTo).trim())throw Error('Choose a delivery agent.');task.assignedTo=String(b.assignedTo).trim().toLowerCase();}task.status=b.status;task.lastActionAt=now;for(const key of ['pickupAt','dropAt','routeHint','weightProofName','cashProofName'] as const)if(b[key]!==undefined)task[key]=String(b[key]).slice(0,2000);if(b.routeStops)task.routeStops=b.routeStops;if(b.cashHandoverMarked!==undefined)task.cashHandoverMarked=Boolean(b.cashHandoverMarked);
 }else if(action==='payment-update'){
  const p=s.payments.find(p=>p.id===b.paymentId);if(!p||p.status!=='Submitted'||p.createdBy&&p.createdBy!==u.id)throw Error('Only your unverified payment may be edited.');const amount=Number(b.amount);if(!Number.isFinite(amount)||amount<=0)throw Error('Enter a positive amount.');if(p.details?.collection==='yes'&&money(amount)!==p.amount)throw Error('Reject and re-enter this receipt to change the amount and reason.');p.amount=money(amount);if(typeof b.referenceNumber==='string'&&b.referenceNumber.trim()&&b.referenceNumber.trim()!==p.reference){const reference=b.referenceNumber.trim(),key='payment:'+reference.toLowerCase();if(s.imports.includes(key)||s.payments.some(x=>x.id!==p.id&&x.reference.toLowerCase()===reference.toLowerCase()))throw Error('Payment reference is already used.');s.imports.push(key);p.reference=reference;}p.details={...p.details,...optional(b,['proofName','verificationNote','voucherNumber','utrNumber'])};
 }else return applyStockV2(s,action,b,u.id);
 s.audit.push({at:now,actor:u.id,action,id:String(b.orderId||b.returnId||b.linkedOrderId||b.paymentId||'')});return s;
}
