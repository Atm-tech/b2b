import {randomUUID} from 'node:crypto';
import type express from 'express';
import {sanitizeAuditMessage,sanitizeAuditPath,type AppUser} from '@aapoorti-b2b/domain';
import type {AuditError} from './system-error-log.js';
export function createSystemErrorCapture(deps:{getUser:(token:string)=>Promise<AppUser|null>;write:(event:AuditError,actor:AppUser|null)=>Promise<unknown>}){
 const originalConsoleError=console.error.bind(console);
 const pending:{event:AuditError;token?:string;actor?:AppUser|null;fallbackLogged?:boolean}[]=[];let running=false;let retry:ReturnType<typeof setTimeout>|undefined;
 const safe=(event:AuditError):AuditError=>({...event,id:event.id||randomUUID(),message:sanitizeAuditMessage(event.message),path:sanitizeAuditPath(event.path),occurredAt:event.occurredAt||new Date().toISOString()});
 async function flush(){if(running)return;running=true;try{while(pending.length){const job=pending[0];try{const actor=job.actor!==undefined?job.actor:job.token?await deps.getUser(job.token):null;await deps.write(job.event,actor);pending.shift();}catch{if(!job.fallbackLogged){originalConsoleError(JSON.stringify({type:'system-error-log-deferred',...job.event}));job.fallbackLogged=true;}if(!retry){retry=setTimeout(()=>{retry=undefined;void flush();},15000);retry.unref?.();}break;}}}finally{running=false;}}
 function record(event:AuditError,token?:string,actor?:AppUser|null){const eventSafe=safe(event);if(pending.length>=1000){originalConsoleError(JSON.stringify({type:'error-log-overflow',...eventSafe}));return;}pending.push({event:eventSafe,token,actor});void flush();}
 const middleware:express.RequestHandler=(req,res,next)=>{
  const id=randomUUID();res.setHeader('X-Request-Id',id);let message='';
  const json=res.json.bind(res);res.json=((body:any)=>{if(res.statusCode>=400){res.setHeader('X-Error-Id',id);message=typeof body?.message==='string'?body.message:typeof body?.error==='string'?body.error:`HTTP ${res.statusCode} request failed`; }return json(body);}) as typeof res.json;
  res.once('finish',()=>{if(res.statusCode<400||req.path==='/system-error-log/report')return;record({id,source:'API',category:res.statusCode>=500?'Server':res.statusCode===401||res.statusCode===403?'Permission':'Validation',message:message||`HTTP ${res.statusCode} request failed`,path:req.originalUrl,method:req.method,status:res.statusCode},req.headers.authorization?.replace(/^Bearer /,''));});next();
 };
 function installProcessCapture(){const monitor=(error:Error)=>{const event=safe({source:'Server',category:'Runtime',message:error});originalConsoleError(JSON.stringify({type:'fatal-system-error',...event}));record(event);};process.on('uncaughtExceptionMonitor',monitor);
 console.error=(...args:unknown[])=>{originalConsoleError(...args);record({source:'Server',category:'Background',message:args.map(arg=>arg instanceof Error?arg.message:typeof arg==='string'?arg.split('\n')[0]:'[details omitted]').join(' ')},undefined,null);};
 return()=>{process.off('uncaughtExceptionMonitor',monitor);console.error=originalConsoleError;};}
 return {middleware,record,installProcessCapture,dispose:()=>{if(retry)clearTimeout(retry);pending.length=0;}};
}
