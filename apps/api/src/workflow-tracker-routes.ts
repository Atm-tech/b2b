import express from 'express';
import type {AppUser} from '@aapoorti-b2b/domain';
import type {PoolClient} from 'pg';
import {loadWorkflowTrack,searchWorkflowOrders,TrackerLookupError} from './workflow-tracker.js';
export function createWorkflowTrackerRouter(deps:{getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(run:(c:Pick<PoolClient,'query'>)=>Promise<T>)=>Promise<T>}){
 const router=express.Router();
 router.use(async(req,res,next)=>{try{
  const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');
  if(!user){res.status(401).json({message:'Sign in to open the workflow tracker.'});return;}
  if(!(user.roles?.length?user.roles:[user.role]).includes('Admin')){res.status(403).json({message:'Only Admin can open the workflow tracker.'});return;}
  res.setHeader('Cache-Control','no-store');next();
 }catch{res.status(503).json({message:'Unable to verify tracker access.'});}});
 router.get('/search',async(req,res)=>{try{
  const q=typeof req.query.q==='string'?req.query.q.trim():'',side=req.query.side||'Auto',page=Number(req.query.page||1);
  if(q.length<2||q.length>160||!['Auto','Sales','Purchase'].includes(String(side))||!Number.isInteger(page)||page<1||page>10000){res.status(400).json({message:'Enter at least two characters and a valid order type/page.'});return;}
  res.json(await deps.transaction(async c=>{await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');return searchWorkflowOrders(c,q,side as 'Auto'|'Sales'|'Purchase',page);}));
 }catch{res.status(503).json({message:'Unable to search orders. Please retry.'});}});
 router.get('/',async(req,res)=>{try{
  const reference=typeof req.query.reference==='string'?req.query.reference.trim():'',side=req.query.side||'Auto';
  if(!reference||reference.length>160||!['Auto','Sales','Purchase'].includes(String(side))){res.status(400).json({message:'Enter a valid full SO/PO reference and order type.'});return;}
  res.setHeader('Cache-Control','no-store');
  const result=await deps.transaction(async c=>{await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');return loadWorkflowTrack(c,reference,side as 'Auto'|'Sales'|'Purchase');});
  res.json(result);
 }catch(error){if(error instanceof TrackerLookupError)res.status(error.status).json({message:error.message});else {console.error('Workflow tracker read failed',error);res.status(503).json({message:'Unable to read the workflow. Please retry.'});}}});
 return router;
}
