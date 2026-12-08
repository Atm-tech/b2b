import {randomUUID} from 'node:crypto';
import type {AppUser} from '@aapoorti-b2b/domain';
import type {StockV2} from './stock-v2.js';
export type StockWorkClaim={id:string;orderId:string;actorId:number;actorName:string;claimedAt:string};
const staffRoles=['Purchaser','Accounts','Admin','Warehouse Manager','In Delivery','Out Delivery','Delivery Manager'];
export function workOrderId(state:StockV2,action:string,payload:any){
 if(['dispatch','receipt','order-ready','purchase-return'].includes(action))return String(payload.orderId||'');
 if(['return-receive','return-discrepancy'].includes(action))return state.returnHandovers?.find(r=>r.id===payload.returnId)?.orderId||'';
 if(action==='return')return state.movements.find(m=>m.id===payload.movementId)?.orderId||'';
 return '';
}
export function assertStockWork(state:StockV2,orderId:string,user:AppUser,token:unknown){
 const claim=state.workClaims?.find(c=>c.orderId===orderId);
 if(!claim||claim.actorId!==user.id||claim.id!==token)throw Error(claim?`${claim.actorName} is handling this job. Open the current claim or ask them to release it.`:'Select Start work before posting this job.');
}
export function changeStockWork(source:StockV2,action:string,payload:any,user:AppUser):StockV2{
 const state=structuredClone(source);state.workClaims||=[];
 const order=state.orders.find(o=>o.id===payload.orderId);if(!order)throw Error('Choose a valid SO or PO.');
 const roles=[user.role,...user.roles||[]];if(!staffRoles.some(r=>roles.includes(r as any)))throw Error('Warehouse work access required.');
 if(action==='work-claim'&&!roles.some(r=>['Accounts','Admin','Warehouse Manager','Delivery Manager',...(order.side==='Purchase'?['In Delivery','Purchaser']:['Out Delivery'])].includes(r)))throw Error('Your role cannot handle this job.');
 const current=state.workClaims.find(c=>c.orderId===order.id);
 if(action==='work-release'){
  assertStockWork(state,order.id,user,payload.workClaimId);state.workClaims=state.workClaims.filter(c=>c.orderId!==order.id);
 }else{
  if(current&&current.actorId!==user.id){
   if(action!=='work-takeover')throw Error(`${current.actorName} is already handling this job. Other jobs remain available.`);
   if(!roles.includes('Admin')||payload.workClaimId!==current.id||typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>300)throw Error('Only Admin can take over the current claim, with a reason.');
  }else if(action==='work-takeover')throw Error('Refresh and select the current occupied job before taking over.');
  if(current?.actorId===user.id)return state;
  if(!order.lines.some(l=>l.quantity>l.fulfilled+l.cancelled)&&!state.movements.some(m=>m.orderId===order.id&&['Receipt','Dispatch'].includes(m.kind)))throw Error('This job has no pending work.');
  state.workClaims=state.workClaims.filter(c=>c.orderId!==order.id);
  state.workClaims.push({id:randomUUID(),orderId:order.id,actorId:user.id,actorName:user.fullName,claimedAt:new Date().toISOString()});
 }
 state.audit.push({at:new Date().toISOString(),actor:user.id,action:action+(action==='work-takeover'?': '+payload.reason.trim():''),id:order.id});return state;
}
export function releaseCompletedStockWork(state:StockV2,action:string,orderId:string){
 const order=state.orders.find(o=>o.id===orderId);
 if(['return','return-receive','return-discrepancy','purchase-return'].includes(action)||order&&order.lines.every(l=>l.quantity<=l.fulfilled+l.cancelled))state.workClaims=(state.workClaims||[]).filter(c=>c.orderId!==orderId);
}
