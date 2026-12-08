/** Date-only bookings made today keep their actual save time. Historical business dates remain stable. */
export function operationTimestamp(value?:string,clock=new Date()){
 const text=String(value||'').trim();
 if(!text)return clock.toISOString();
 const dateOnly=/^\d{4}-\d{2}-\d{2}$/.test(text);
 if(dateOnly&&text===clock.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}))return clock.toISOString();
 const date=new Date(dateOnly?text+'T12:00:00.000Z':text);
 return Number.isNaN(date.getTime())?clock.toISOString():date.toISOString();
}
