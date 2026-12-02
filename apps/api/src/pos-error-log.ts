import {createHash,randomUUID} from 'node:crypto';
import {sanitizeAuditMessage} from '@aapoorti-b2b/domain';
export function safePosError(value:unknown){return sanitizeAuditMessage(String(value??'').slice(0,3000)).replace(/\b(password|pin|token|secret|authorization)\s*[:=]\s*[^\s,;]+/gi,'$1=[redacted]').replace(/\b[6-9]\d{9}\b/g,'[mobile]').slice(0,1500)}
export function posLogActor(db:any,authorization=''){
 const token=authorization.replace(/^Bearer /,'');if(!token)return null;
 const session=db.authSessions?.[createHash('sha256').update(token).digest('hex')];
 return session&&Date.now()-session.last<3600000?session:null;
}
export function appendPosError(db:any,input:any,actor:any=null){
 db.errorLog??=[];const entry={id:randomUUID(),at:new Date().toISOString(),source:['API','Frontend','Printer','Manual','Server'].includes(input.source)?input.source:'Frontend',category:safePosError(input.category||'Error').slice(0,50),message:safePosError(input.message||'Unknown error'),path:String(input.path||'').split('?')[0].slice(0,180),status:Number.isInteger(input.status)?input.status:null,cashier:actor?.user?.name||'',terminal:actor?.terminal||'',reviewedAt:null,reviewedBy:'',note:''};
 db.errorLog.push(entry);if(db.errorLog.length>2000)db.errorLog.splice(0,db.errorLog.length-2000);return entry;
}
export function posErrorRoute(db:any,path:string,method:string,body:any,authorization:string,query:any){
 if(!path.startsWith('/error-log'))return undefined;
 const actor=posLogActor(db,authorization);if(!actor)throw Object.assign(Error('Sign in to use the error log.'),{status:401});
 if(path==='/error-log'&&method==='POST'){if(!String(body.message||'').trim())throw Object.assign(Error('Enter an error note.'),{status:400});const now=Date.now(),recent=(db.errorLog||[]).filter((e:any)=>e.cashier===actor.user.name&&now-Date.parse(e.at)<60000);if(recent.length>=20)throw Object.assign(Error('Too many reports. Wait one minute.'),{status:429});return appendPosError(db,{source:['Frontend','Printer','Manual'].includes(body.source)?body.source:'Manual',category:body.category||'Operator note',message:body.message,path:body.path},actor)}
 if(actor.user.role!=='admin')throw Object.assign(Error('Only POS Administrator can view or review the error log.'),{status:403});
 if(path==='/error-log'&&method==='GET'){const q=String(query.q||'').toLowerCase().slice(0,150),items=(db.errorLog||[]).filter((e:any)=>(query.review!=='open'||!e.reviewedAt)&&(!q||[e.id,e.message,e.category,e.cashier,e.terminal].some(v=>String(v).toLowerCase().includes(q)))).slice().reverse();return {items:items.slice(0,100),total:items.length,retention:2000}}
 if(path==='/error-log/review'&&method==='POST'){const entry=(db.errorLog||[]).find((e:any)=>e.id===body.id);if(!entry)throw Object.assign(Error('Error reference not found.'),{status:404});entry.reviewedAt=new Date().toISOString();entry.reviewedBy=actor.user.name;entry.note=safePosError(body.note||'Reviewed');return {ok:true}}
 throw Object.assign(Error('Unknown error-log action.'),{status:404});
}
