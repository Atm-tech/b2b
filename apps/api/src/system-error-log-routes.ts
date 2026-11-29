import express from 'express';
import type {PoolClient} from 'pg';
import type {AppUser} from '@aapoorti-b2b/domain';
import {errorLogViewer,listSystemErrors,recordSystemError,reviewSystemError} from './system-error-log.js';
type C=Pick<PoolClient,'query'>;
export function createSystemErrorLogRouter(deps:{getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(run:(c:C)=>Promise<T>)=>Promise<T>}){
 const router=express.Router();const rates=new Map<string,{at:number;count:number}>();let globalRate={at:Date.now(),count:0};
 router.post('/report',async(req,res)=>{try{
  const now=Date.now();if(now-globalRate.at>60000){globalRate={at:now,count:0};for(const [key,value]of rates)if(now-value.at>60000)rates.delete(key);}
  const ip=req.ip||'unknown';const rate=rates.get(ip)||{at:now,count:0};if(now-rate.at>60000){rate.at=now;rate.count=0;}rate.count++;rates.set(ip,rate);globalRate.count++;
  if(rate.count>30||globalRate.count>200){res.status(429).json({message:'Error reports are temporarily limited. Retry shortly.'});return;}
  const events=req.body?.events;if(!Array.isArray(events)||!events.length||events.length>20||JSON.stringify(events).length>30000||events.some(e=>!e||typeof e.message!=='string'||e.message.length>2000||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(e.id||''))){res.status(400).json({message:'Invalid error report.'});return;}
  const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');
  await deps.transaction(async c=>{for(const event of events){const actor=user&&!event.anonymous&&String(event.actorHint)===String(user.id)?user:null;await recordSystemError(c,{...event,source:'Frontend',category:['Validation','Runtime','Network','Error'].includes(event.category)?event.category:'Error'},actor);}});res.json({ok:true});
 }catch{res.status(503).json({message:'Error log is temporarily unavailable. Retry later.'});}});
 router.use(async(req,res,next)=>{try{const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');if(!errorLogViewer(user)){res.status(403).json({message:'Only Admin or SM can open the error log book.'});return;}res.locals.user=user;res.setHeader('Cache-Control','no-store');next();}catch{res.status(503).json({message:'Unable to verify log book access.'});}});
 router.get('/',async(req,res)=>{try{res.json(await deps.transaction(c=>listSystemErrors(c,res.locals.user,req.query)));}catch(error){res.status(400).json({message:error instanceof Error?error.message:'Unable to load the error log.'});}});
 router.post('/:id/review',async(req,res)=>{try{res.json(await deps.transaction(c=>reviewSystemError(c,res.locals.user,String(req.params.id),req.body?.note)));}catch(error){res.status(409).json({message:error instanceof Error?error.message:'Unable to review this error.'});}});
 return router;
}
