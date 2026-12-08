import type {RequestHandler} from 'express';
import type {AppUser} from '@aapoorti-b2b/domain';
import {hashStaffPassword} from './staff-roster.js';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
export async function initializeAnalystAccount(db:Db){
 await db.query("SELECT pg_advisory_xact_lock(hashtextextended('analyst-ana-2026-12-08',0))");
 const key='analyst-ana-2026-12-08';if((await db.query('SELECT key FROM settings WHERE key=$1',[key])).rows.length)return;
 const existing=(await db.query("SELECT id,role,roles_json FROM users WHERE lower(username)='ana' FOR UPDATE")).rows[0];
 if(existing){if(![existing.role,...existing.roles_json||[]].includes('Data Analyst'))throw Error('The ana login already belongs to a different role.');}
 else await db.query(`INSERT INTO users(username,full_name,mobile_number,role,roles_json,warehouse_ids_json,password,active,must_change_password) VALUES('ana','Operations Analyst','','Data Analyst','["Data Analyst"]','[]',$1,TRUE,TRUE)`,[hashStaffPassword('1234')]);
 await db.query('INSERT INTO settings(key,value_json) VALUES($1,$2::jsonb)',[key,JSON.stringify({appliedAt:new Date().toISOString(),username:'ana'})]);
}
export function analystReadOnly(getUser:(token:string)=>Promise<AppUser|null>):RequestHandler{return async(req,res,next)=>{
 if(['GET','HEAD','OPTIONS'].includes(req.method)||/^\/auth(?:\/|$)/.test(req.path)||/^\/stock-v2\/draft\//.test(req.path)||req.path==='/system-errors/client'){next();return;}
 try{const token=req.headers.authorization?.replace(/^Bearer /,'');if(!token){next();return;}const user=await getUser(token);if(user&&(user.username.toLowerCase()==='ana'||[user.role,...user.roles||[]].every(r=>r==='Data Analyst'))){res.status(403).json({message:'This analyst account is read only. Operational changes are not allowed.'});return;}next();}catch{res.status(503).json({message:'Unable to verify analyst access.'});}
};}
