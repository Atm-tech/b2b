export type BillQueueLine={id:string;cartId?:string;createdAt:string;shopName?:string;supplierName?:string;quantity?:number;quantityOrdered?:number;totalAmount:number};
export type BillQueueSort='oldest'|'newest'|'party'|'amount'|'quantity';
const queueDateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
export function billQueueDate(value:string){return queueDateFormat.format(new Date(value));}
export function matchesBillQueue(lines:BillQueueLine[],filter:{search:string;from:string;to:string},orderNumber?:string){
 const words=filter.search.trim().toLowerCase().split(/\s+/).filter(Boolean),text=lines.map(l=>[orderNumber,l.id,l.cartId,l.shopName,l.supplierName].filter(Boolean).join(' ')).join(' ').toLowerCase();
 const date=lines.map(l=>billQueueDate(l.createdAt)).sort().at(-1)||'';
 return words.every(w=>text.includes(w))&&(!filter.from||date>=filter.from)&&(!filter.to||date<=filter.to);
}
export function compareBillQueue(a:BillQueueLine[],b:BillQueueLine[],sort:BillQueueSort){
 const date=(lines:BillQueueLine[])=>Math.min(...lines.map(l=>new Date(l.createdAt).getTime())),sum=(lines:BillQueueLine[],qty=false)=>lines.reduce((n,l)=>n+(qty?l.quantity??l.quantityOrdered??0:l.totalAmount),0);
 return (sort==='party'?String(a[0]?.shopName||a[0]?.supplierName||'').localeCompare(String(b[0]?.shopName||b[0]?.supplierName||'')):sort==='amount'?sum(b)-sum(a):sort==='quantity'?sum(b,true)-sum(a,true):sort==='newest'?date(b)-date(a):date(a)-date(b))||String(a[0]?.cartId||a[0]?.id).localeCompare(String(b[0]?.cartId||b[0]?.id));
}
