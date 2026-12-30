import {randomUUID} from 'node:crypto';
import type {AppUser} from '@aapoorti-b2b/domain';
import {stockOnHand,reservedStock,type StockV2,type PickIssue} from './stock-v2.js';
import {allocateFifo} from './stock-v2-fifo.js';
import {assertStockWork} from './stock-v2-work.js';

export function changePickIssue(source:StockV2,action:string,b:any,u:AppUser){
 const s=structuredClone(source);
 const now=new Date().toISOString(),issues=s.pickIssues||=[];
 const reporting=action==='pick-report';
 const existing=reporting?undefined:issues.find(r=>r.id===b.issueId&&r.status==='Pending');
 if(!reporting&&!existing)throw Error('Report already reviewed or unavailable.');
 const o=s.orders.find(o=>o.id===(reporting?b.orderId:existing!.orderId)&&o.side==='Sales');
 const l=o?.lines.find(l=>l.id===(reporting?b.lineId:existing!.lineId));
 if(!o||!l||o.lines.some(line=>line.fulfilled>0)||s.dockets?.some(d=>o.lines.some(line=>line.id===d.salesOrderId)))throw Error('Choose an open SO before docket creation.');
 const sku=l.variantId,remaining=l.quantity-l.cancelled;
 let report:PickIssue;
 if(reporting){
  assertStockWork(s,o.id,u,b.workClaimId);
  if(issues.some(r=>r.orderId===o.id&&r.status==='Pending'))throw Error('Wait for the current picking report to be reviewed.');
  const {quantity,kind,replace}=b;
  if(!['Damage','Expired','Short'].includes(kind)||!Number.isFinite(quantity)||quantity<=0||quantity>remaining||!Number.isFinite(replace)||replace<0||replace>quantity||kind==='Short'&&replace!==0)throw Error('Check the affected and replacement quantities.');
  if(typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>300)throw Error('Enter a reason (max 300 characters).');
  if(kind!=='Short'&&!b.photo)throw Error('Attach a photo of the affected stock.');
  if(b.photo&&(typeof b.photo!=='string'||b.photo.length>900000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(b.photo)))throw Error('Use a JPEG photo under 650 KB.');
  const id=randomUUID();
  report={id,orderId:o.id,lineId:l.id,sku,article:s.variants.find(v=>v.id===sku)?.name||sku,party:o.party,
   kind,quantity,replace,reason:b.reason.trim(),photo:!!b.photo,pickerId:u.id,picker:u.fullName,at:now,status:'Pending'};
  if(kind!=='Short'){
   const onHand=stockOnHand(s,sku);
   if(quantity>onHand)throw Error('Affected quantity exceeds recorded physical stock. Check the SKU and count.');
   if(replace>Math.max(0,onHand-reservedStock(s,sku))+1e-8)throw Error('Not enough unreserved replacement stock. Reduce the replacement quantity.');
   const allocations=allocateFifo(s,sku,quantity);
   s.movements.push({id,kind:'Picking hold',condition:kind,variantId:sku,quantity:-quantity,rate:l.rate,gstRate:l.gstRate,reference:id,createdAt:now,actor:u.id,allocations});
  }
  issues.push(report);
 }else{
  report=existing!;
  if(report.pickerId===u.id)throw Error('A different warehouse manager or admin must verify this report.');
  if(!['Approved','Rejected'].includes(b.decision))throw Error('Choose a review decision.');
  const note=typeof b.note==='string'?b.note.trim().slice(0,300):'';
  if(b.decision==='Rejected'){
   if(!note)throw Error('Explain why the count or condition was incorrect.');
   // A hold only consumes existing lots. Voiding it restores those exact allocations.
   s.movements=s.movements.filter(m=>!(m.kind==='Picking hold'&&m.id===report.id));
  }else{
   const reduction=report.quantity-report.replace;
   if(reduction>remaining)throw Error('Order quantity changed. Review again.');
   l.cancelled+=reduction;
  }
  Object.assign(report,{reviewer:u.fullName,reviewerId:u.id,reviewedAt:now,note,status:b.decision});
 }
 s.audit.push({id:report.id,action,actor:u.id,at:now});
 return {state:s,report};
}
