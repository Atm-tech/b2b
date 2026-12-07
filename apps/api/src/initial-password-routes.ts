import express from 'express';
import type {AppUser} from '@aapoorti-b2b/domain';
import type {PoolClient} from 'pg';
import {changeInitialPassword} from './staff-roster.js';
type Db=Pick<PoolClient,'query'>;
type Deps={getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(run:(db:Db)=>Promise<T>)=>Promise<T>};
export function initialPasswordBoundary(getUser:Deps['getUser']):express.RequestHandler{return async(req,res,next)=>{
 const token=req.headers.authorization?.replace(/^Bearer /,'');
 if(!token||['/auth/login','/auth/password','/auth/logout','/auth/session'].includes(req.path)){next();return;}
 try{const user=await getUser(token);if(user?.mustChangePassword){res.status(403).json({code:'PASSWORD_CHANGE_REQUIRED',message:'Create your own password before opening the workspace.'});return;}next();}catch{res.status(503).json({message:'Unable to verify your account.'});}
};}
export function createInitialPasswordRouter(deps:Deps){const router=express.Router();router.post('/password',async(req,res)=>{
 const token=req.headers.authorization?.replace(/^Bearer /,'')||'';
 try{const user=await deps.getUser(token);if(!user){res.status(401).json({message:'Sign in again.'});return;}await deps.transaction(db=>changeInitialPassword(db,user.id,token,req.body?.password));res.setHeader('Cache-Control','no-store');res.json({user:{...user,mustChangePassword:false}});}catch(e){res.status(400).json({message:e instanceof Error?e.message:'Password could not be saved.'});}
 });return router;}
