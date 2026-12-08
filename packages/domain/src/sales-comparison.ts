export function salesComparisonRanges(mode:string,date:string,now=new Date()){
 if(!['day','week','month'].includes(mode))throw Error('Choose day, week or month.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw Error('Choose a valid date.');
 const today=now.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});if(date>today)throw Error('Choose today or an earlier date.');
 const shift=(key:string,days:number)=>{const at=new Date(key+'T00:00:00Z');at.setUTCDate(at.getUTCDate()+days);return at.toISOString().slice(0,10);};
 const midnight=(key:string)=>new Date(key+'T00:00:00+05:30');
 let start=date,previousStart=shift(date,-1),previousCap=date;
 if(mode==='week'){const weekday=new Date(date+'T00:00:00Z').getUTCDay();start=shift(date,-((weekday+6)%7));previousStart=shift(start,-7);previousCap=start;}
 if(mode==='month'){start=date.slice(0,7)+'-01';const at=new Date(start+'T00:00:00Z');at.setUTCMonth(at.getUTCMonth()-1);previousStart=at.toISOString().slice(0,10);previousCap=start;}
 const currentStart=midnight(start),currentEnd=midnight(shift(date,1));
 const priorStart=midnight(previousStart),previousEnd=new Date(Math.min(midnight(previousCap).getTime(),priorStart.getTime()+currentEnd.getTime()-currentStart.getTime()));
 return {mode,date,currentStart:currentStart.toISOString(),currentEnd:currentEnd.toISOString(),previousStart:priorStart.toISOString(),previousEnd:previousEnd.toISOString(),live:date===today,basis:'business-date' as const};
}
