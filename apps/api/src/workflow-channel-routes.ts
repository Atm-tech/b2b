import {workflowWhatsAppUrl,canOpenWhatsAppWorkflow} from "./workflow-whatsapp.js";
import express from 'express';
import type {PoolClient} from 'pg';
import type {AppUser} from '@aapoorti-b2b/domain';
import {requestWorkflowKeys,resolveWorkflowKey} from './workflow-channel-access.js';
import {selectWorkflow,workflowState,runWorkflow,assertWorkflowContext,type WorkflowLease} from './workflow-channel.js';
type Db=Pick<PoolClient,'query'>;
type Deps={getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(run:(db:Db)=>Promise<T>)=>Promise<T>};
export function createWorkflowChannelRouter(deps:Deps){const router=express.Router();
 router.use(async(req,res,next)=>{try{const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');if(!user)throw Error('Login required.');res.locals.user=user;res.setHeader('Cache-Control','no-store');next();}catch{res.status(403).json({message:'Login required.'});}});
 router.post('/states',async(req,res)=>{
  const keys=req.body?.keys;
  if(!Array.isArray(keys)||!keys.length||keys.length>50){res.status(400).json({message:'Choose between one and fifty work items.'});return;}
  try{const states=await deps.transaction(async db=>{const result=[];for(const input of keys){
   try{const key=await resolveWorkflowKey(db,input,res.locals.user);result.push({...await workflowState(db,key),whatsappUrl:await canOpenWhatsAppWorkflow(db,key,res.locals.user)?workflowWhatsAppUrl(key):undefined});}
   catch{result.push(null);}
  }return result;});res.json({states});}catch{res.status(503).json({message:'Unable to refresh work items.'});}
 });
 for(const action of ['state','select','takeover','history'])router.post('/'+action,async(req,res)=>{try{const result=await deps.transaction(async db=>{const key=await resolveWorkflowKey(db,req.body,res.locals.user);if(action==='state')return {...await workflowState(db,key),whatsappUrl:await canOpenWhatsAppWorkflow(db,key,res.locals.user)?workflowWhatsAppUrl(key):undefined};if(action==='history')return {events:(await db.query('SELECT e.previous_channel,e.channel,e.version,e.reason,e.actor_id,e.created_at,u.full_name AS actor_name FROM workflow_channel_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.kind=$1 AND e.entity_id=$2 ORDER BY e.created_at DESC LIMIT 100',[key.kind,key.id])).rows};return selectWorkflow(db,key,req.body.channel,res.locals.user,action==='takeover',req.body.version,String(req.body.reason||''));});res.json(result);}catch(e:any){res.status(409).json({message:e.message||'Unable to select workflow channel.',code:e.code,state:e.state});}});
 router.post('/resolve',async(req,res)=>{try{const keys=await deps.transaction(db=>requestWorkflowKeys(db,String(req.body.path||''),req.body.body,res.locals.user));res.json({keys});}catch(e:any){res.status(403).json({message:e.message||'Work item unavailable.'});}});
 return router;
}
export function workflowMutationBoundary(deps:Deps):express.RequestHandler{return async(req,res,next)=>{
 if(['GET','HEAD','OPTIONS'].includes(req.method)||req.path.startsWith('/workflow-channel')){next();return;}
 try{const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');if(!user){next();return;}
 const keys=await deps.transaction(db=>requestWorkflowKeys(db,req.path,req.body,user));if(!keys.length){next();return;}
 let supplied:WorkflowLease[]=[];try{supplied=JSON.parse(String(req.headers['x-workflow-leases']||'[]'));}catch{throw Error('Reopen this work item to select App.');}
 if(!Array.isArray(supplied)||supplied.length>300)throw Error('Invalid workflow selection.');
 const leases=keys.map(key=>{const selected=supplied.find(s=>s.kind===key.kind&&s.id===key.id&&Number.isSafeInteger(s.version));if(!selected)throw Object.assign(Error(`${key.id}: select Open in App first, or reset and take over from WhatsApp.`),{code:'WORKFLOW_CHANNEL_REQUIRED'});return {...key,version:selected.version};});
 await runWorkflow({channel:'App',leases},()=>deps.transaction(assertWorkflowContext));
 runWorkflow({channel:'App',leases},()=>next());
 }catch(e:any){res.status(409).json({message:e.message||'This work item is open in another channel.',code:e.code||'WORKFLOW_CHANNEL_REQUIRED'});}
 };}
