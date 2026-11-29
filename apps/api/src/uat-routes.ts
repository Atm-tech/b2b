import {prepareUatOperators} from "./uat-operators.js";
import {previewUatReset,resetUat} from "./uat-reset.js";
import express from 'express';
import type {AppUser,AppSnapshot} from '@aapoorti-b2b/domain';
import type {PoolClient} from 'pg';
import {createUatRun,isUatAdmin,monitorUat,scopeUatSnapshot,uatEnabled,uatResources} from './uat.js';
type Db=Pick<PoolClient,'query'>;
type Deps={getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(run:(db:Db)=>Promise<T>)=>Promise<T>};
export function createUatRouter(deps:Deps){
 const router=express.Router();
 router.use(async(req,res,next)=>{try{const u=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');if(!u){res.status(401).json({message:'Sign in to use the UAT tester.'});return;}res.locals.user=u;res.setHeader('Cache-Control','no-store');next();}catch{res.status(503).json({message:'Unable to verify UAT access.'});}});
 router.post('/operators',async(_req,res)=>{try{res.json(await deps.transaction(db=>prepareUatOperators(db,res.locals.user)));}catch(e){res.status(403).json({message:e instanceof Error?e.message:'Unable to prepare UAT logins.'});}});
 router.get('/:id/reset-preview',async(req,res)=>{try{res.json(await deps.transaction(db=>previewUatReset(db,req.params.id as string,res.locals.user)));}catch(e){res.status(409).json({message:e instanceof Error?e.message:'Unable to preview reset.'});}});
 router.post('/:id/reset',async(req,res)=>{try{res.json(await deps.transaction(async db=>{const result=await resetUat(db,req.params.id as string,res.locals.user,req.body);return {...result,run:await monitorUat(db,req.params.id as string,res.locals.user)};}));}catch(e){res.status(409).json({message:e instanceof Error?e.message:'Reset failed; no data was removed.'});}});
 router.get('/setup',async(_req,res)=>{if(!isUatAdmin(res.locals.user)){res.status(403).json({message:'Only Admin can prepare testers.'});return;}try{res.json(await deps.transaction(async db=>({enabled:uatEnabled(),reason:uatEnabled()?'Local test database. No real payments.':'Run UAT on the local test database with WhatsApp sending disabled.',users:(await db.query('SELECT username,full_name AS name,roles_json AS roles,warehouse_ids_json AS "warehouseIds" FROM users WHERE active=TRUE ORDER BY username')).rows,warehouses:(await db.query('SELECT id,name FROM warehouses ORDER BY name')).rows})));}catch{res.status(503).json({message:'Unable to load UAT setup.'});}});
 router.get('/active',async(_req,res)=>{try{const u=res.locals.user as AppUser;res.json(await deps.transaction(async db=>(await db.query("SELECT id,label,status FROM uat_runs WHERE status='Active' AND ($1 OR participants ? $2) ORDER BY created_at DESC LIMIT 1",[isUatAdmin(u),u.username.toLowerCase()])).rows[0]||null));}catch{res.status(503).json({message:'Unable to check the active test run.'});}});
 router.get('/',async(req,res)=>{try{res.json(await deps.transaction(async db=>{const u=res.locals.user as AppUser;const result=(await db.query("SELECT id FROM uat_runs WHERE ($1 OR participants ? $2) ORDER BY created_at DESC LIMIT 1",[isUatAdmin(u),u.username.toLowerCase()])).rows[0];return result?await monitorUat(db,result.id,u):null;}));}catch(e){res.status(409).json({message:e instanceof Error?e.message:'Unable to check UAT evidence.'});}});
 router.post('/',async(req,res)=>{try{const u=res.locals.user as AppUser;if(!isUatAdmin(u)){res.status(403).json({message:'Only Admin can create a UAT run.'});return;}res.json(await deps.transaction(async db=>{const id=await createUatRun(db,u,req.body);return monitorUat(db,id,u);}));}catch(e){res.status(409).json({message:e instanceof Error?e.message:'Unable to prepare UAT.'});}});
 router.post('/:id/issues',async(req,res)=>{try{res.json(await deps.transaction(async db=>{const u=res.locals.user as AppUser;await monitorUat(db,req.params.id as string,u);const note=String(req.body?.note||'').trim();if(!note||note.length>2000)throw Error('Enter an issue note, up to 2,000 characters.');await db.query("INSERT INTO uat_events(run_id,actor,action,detail) VALUES($1,$2,'Tester issue',$3)",[req.params.id,u.username,note]);return {ok:true};}));}catch(e){res.status(409).json({message:e instanceof Error?e.message:'Unable to record issue.'});}});
 router.post('/:id/close',async(req,res)=>{if(!isUatAdmin(res.locals.user)){res.status(403).json({message:'Only Admin can close UAT.'});return;}try{res.json(await deps.transaction(async db=>{await monitorUat(db,req.params.id as string,res.locals.user);await db.query("UPDATE uat_runs SET status='Closed' WHERE id=$1",[req.params.id]);await db.query("INSERT INTO uat_events(run_id,actor,action,detail) VALUES($1,$2,'Closed','Archived for review; no automatic business sign-off or stock reset.')",[req.params.id,res.locals.user.username]);return {ok:true};}));}catch{res.status(409).json({message:'Unable to close UAT.'});}});
 return router;
}
// Protect guessed IDs as well as normal screens. Existing role checks still apply.
export function uatBoundary(deps:Deps):express.RequestHandler{return async(req,res,next)=>{
 try{
  if(req.path.startsWith('/uat')||req.path==='/auth/login'){next();return;}
  const data=await deps.transaction(async db=>{
   const runs=await uatResources(db);if(!runs.length)return null;
   const user=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');
   const needsReferences=runs.some(r=>!user||(!isUatAdmin(user)&&(r.status!=='Active'||!r.participants.includes(user.username.toLowerCase()))));
   const refs=needsReferences?(await db.query(`WITH refs AS (
    SELECT r.id AS run_id,s.id AS ref FROM uat_runs r JOIN sales_orders s ON s.product_sku=r.sku UNION SELECT r.id,s.cart_id FROM uat_runs r JOIN sales_orders s ON s.product_sku=r.sku WHERE s.cart_id IS NOT NULL
    UNION SELECT r.id,p.id FROM uat_runs r JOIN purchase_orders p ON p.product_sku=r.sku UNION SELECT r.id,p.cart_id FROM uat_runs r JOIN purchase_orders p ON p.product_sku=r.sku WHERE p.cart_id IS NOT NULL
   ) SELECT run_id,ref FROM refs UNION SELECT f.run_id,p.id FROM refs f JOIN payments p ON p.linked_order_id=f.ref
   UNION SELECT f.run_id,t.id FROM refs f JOIN delivery_tasks t ON t.linked_order_id=f.ref OR t.linked_order_ids_json ? f.ref
   UNION SELECT f.run_id,t.id FROM refs f JOIN sales_return_transfers t ON t.order_id=f.ref
   UNION SELECT f.run_id,t.id FROM refs f JOIN whatsapp_packing_reviews t ON t.cart_id=f.ref`)).rows:[];
   return {runs,user,refs};
  });
  if(!data){next();return;}
  const {runs,user,refs}=data;const hidden=runs.filter(r=>!user||(!isUatAdmin(user)&&(r.status!=='Active'||!r.participants.includes(user.username.toLowerCase()))));
  const denied=new Set(hidden.flatMap(r=>[r.sku,r.supplier_id,r.shop_id,...refs.filter(f=>f.run_id===r.id).map(f=>f.ref)]));
  if(!denied.size){next();return;}
  const values:string[]=[];const collect=(v:unknown)=>{if(typeof v==='string')values.push(v);else if(Array.isArray(v))v.forEach(collect);else if(v&&typeof v==='object')Object.values(v).forEach(collect);};collect(req.body);collect(req.query);for(const part of req.path.split('/')){try{values.push(decodeURIComponent(part));}catch{}}
  if(values.some(v=>denied.has(v))){res.status(403).json({message:'These UAT records are restricted to the assigned test team.'});return;}
  if(req.method!=='GET'&&values.some(v=>runs.some(r=>v===r.sku))&&/^\/(?:sales-orders|purchase-orders)/.test(req.path)){
   const run=runs.find(r=>values.includes(r.sku));const parties=runs.flatMap(r=>[r.shop_id,r.supplier_id]);
   if(run&&values.some(v=>parties.includes(v)&&![run.shop_id,run.supplier_id].includes(v))){res.status(409).json({message:'Do not mix UAT runs in one order.'});return;}
  }
  const json=res.json.bind(res);res.json=((body:any)=>{
   if(body?.metrics&&Array.isArray(body.salesOrders))return json(scopeUatSnapshot(body as AppSnapshot,user||undefined,runs));
   const prune=(value:any):any=>Array.isArray(value)?value.filter(v=>!v||typeof v!=='object'||!Object.entries(v).some(([k,x])=>['id','sku','productSku','product_sku','counterpartyId','counterparty_id','linkedOrderId','orderId'].includes(k)&&denied.has(x as string))).map(prune):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,prune(v)])):value;
   return json(prune(body));
  }) as typeof res.json;next();
 }catch(error){console.error('UAT access check failed',error);res.status(503).json({message:'Unable to verify test-data access.'});}
};}
