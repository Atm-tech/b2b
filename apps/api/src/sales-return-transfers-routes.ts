import {eligibleReturnOrders,canRequestSalesReturn} from "./return-order-access.js";
import express from 'express';
import type {PoolClient} from 'pg';
import {isSalesTeamManager,type AppUser} from '@aapoorti-b2b/domain';
import {listReturnTransfers,requestReturnTransfer,decideReturnTransfer,receiveReturnTransfer,flagReturnDiscrepancy,returnNotifications,readReturnNotifications,returnWarehouseUser} from './sales-return-transfers.js';
type C=Pick<PoolClient,'query'>;
export function createReturnTransfersRouter(deps:{getUser:(token:string)=>Promise<AppUser|null>;transaction:<T>(run:(c:C)=>Promise<T>)=>Promise<T>}){
 const router=express.Router();router.use(async(req,res,next)=>{try{const u=await deps.getUser(req.headers.authorization?.replace(/^Bearer /,'')||'');if(!u||(!returnWarehouseUser(u)&&!canRequestSalesReturn(u)&&!isSalesTeamManager(u))){res.status(403).json({message:'Use a sales or warehouse login.'});return;}res.locals.user=u;res.setHeader('Cache-Control','no-store');next();}catch{res.status(503).json({message:'Unable to verify return access.'});}});
 const run=(fn:(c:C,u:AppUser,req:express.Request)=>Promise<unknown>):express.RequestHandler=>async(req,res)=>{try{res.json(await deps.transaction(c=>fn(c,res.locals.user,req)));}catch(error){res.status(409).json({message:error instanceof Error?error.message:'Return action failed.'});}};
 router.get('/eligible-orders',run((c,u)=>eligibleReturnOrders(c,u)));
 router.get('/',run((c,u)=>listReturnTransfers(c,u)));
 router.get('/notifications',run((c,u)=>returnNotifications(c,u)));
 router.post('/notifications/read',run((c,u,req)=>readReturnNotifications(c,u,req.body?.ids)));
 router.post('/',run((c,u,req)=>requestReturnTransfer(c,u,req.body)));
 router.post('/:id/decision',run((c,u,req)=>decideReturnTransfer(c,u,String(req.params.id),req.body)));
 router.post('/:id/receive',run((c,u,req)=>receiveReturnTransfer(c,u,String(req.params.id),req.body)));
 router.post('/:id/discrepancy',run((c,u,req)=>flagReturnDiscrepancy(c,u,String(req.params.id),req.body)));
 return router;
}
