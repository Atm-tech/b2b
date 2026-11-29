import type {AppUser} from './index.js';
export const isOwnerAccount=(u?:Partial<Pick<AppUser,'role'|'roles'>>|null)=>Boolean(u&&(u.roles?.length?u.roles:[u.role]).includes('Owner'));
export type OwnerTab='home'|'purchase'|'sales'|'delays'|'team';
export type OwnerOrder={side:string;reference:string;party:string;owner:string;createdAt:string;quantity:number;received:number;goodsValue:number;bill:number;verified:number;pending:number;status:string};
export type OwnerDelay={id:string;reference:string;side:string;party:string;role:string;owner:string;reason:string;since:string;minutes:number;band:number;amount:number};
export type OwnerPerformance={role:string;username:string;name:string;metric:string;completed:number;quantity:number;value:number};
export type OwnerCompletion={stage:string;total:number;completed:number;pending:number;overdue:number;percent:number|null};
export type OwnerReport={asOf:string;from:string;to:string;tab:OwnerTab;completion?:OwnerCompletion[];summary:{purchases:number;purchaseValue:number;sales:number;salesValue:number;verifiedCollections:number;verifiedSupplierPayments:number;unverifiedReceipts:number;pendingCollection:number;pendingSupplier:number;pendingDeliveries:number;pendingReceipts:number;delayedCases:number};items:(OwnerOrder|OwnerDelay|OwnerPerformance)[];total:number;page:number;pageSize:number;roleTotals:{role:string;completed:number;people:number}[]};
/** O(1), every day 11:00-19:00 IST, matching the operational delay clock. */
export function ownerWorkingMinutes(start:string,now=Date.now()){
 const time=Date.parse(start);if(!Number.isFinite(time)||!Number.isFinite(now))return null;
 const accumulated=(t:number)=>{const minutes=t/60000+330,day=Math.floor(minutes/1440);return day*480+Math.min(480,Math.max(0,minutes-day*1440-660));};
 return Math.max(0,accumulated(now)-accumulated(time));
}
