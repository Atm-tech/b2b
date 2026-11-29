import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import express from 'express';
import {smApprovalNotifications} from '../src/sm-approvals.js';
import {createSalesControlsRouter} from '../src/sales-controls-routes.js';
test('approval inbox is restricted to SM',async()=>{
 let reads=0;
 const app=express();app.use(createSalesControlsRouter({getUser:async()=>({id:1,username:'s1',role:'Sales',roles:['Sales']}) as any,transaction:async()=>{reads++;return {} as any;}}));
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 try{assert.equal((await fetch('http://127.0.0.1:'+(server.address() as any).port+'/approval-notifications')).status,403);assert.equal(reads,0);}finally{await new Promise<void>(r=>server.close(()=>r()));}
});
const url=process.env.OPERATIONS_TEST_DATABASE_URL;
test('pending approvals combine all SM queues, paginate oldest first and drop decided requests',{skip:!url},async()=>{
 assert.ok(['127.0.0.1','localhost'].includes(new URL(url!).hostname));const db=new pg.Client({connectionString:url});await db.connect();
 try{await db.query('BEGIN');const schema='sm_approvals_'+randomUUID().replaceAll('-','');await db.query(`CREATE SCHEMA ${schema}`);await db.query(`SET LOCAL search_path TO ${schema}`);
 await db.query(`CREATE TABLE users(id INT,username TEXT);
 CREATE TABLE sales_control_requests(id TEXT,kind TEXT,target TEXT,owner_id INT,reason TEXT,status TEXT,created_at TIMESTAMPTZ);
 CREATE TABLE sales_return_transfers(id TEXT,order_id TEXT,owner_name TEXT,category TEXT,note TEXT,warehouse_note TEXT,status TEXT,created_at TIMESTAMPTZ);
 CREATE TABLE delivery_exceptions(id TEXT,order_id TEXT,agent_username TEXT,report_json JSONB,status TEXT,updated_at TIMESTAMPTZ);
 CREATE TABLE collection_visit_reports(id TEXT,order_ids JSONB,agent_username TEXT,kind TEXT,note TEXT,status TEXT,created_at TIMESTAMPTZ);
 INSERT INTO users VALUES(1,'s1');
 INSERT INTO sales_control_requests SELECT 'A'||n,'Amendment','SO'||n,1,'Change qty','Pending','2026-11-29'::timestamptz+n*INTERVAL '1 minute' FROM generate_series(1,11)n;
 INSERT INTO sales_control_requests VALUES('DECIDED','Stock','SO',1,'Done','Approved','2026-11-28');
 INSERT INTO sales_return_transfers VALUES('R','SO1','s1','Normal','Return','','Pending SM','2026-11-29T01:00Z');
 INSERT INTO delivery_exceptions VALUES('E','SO2','driver','{"kind":"Shop closed","reason":"Closed"}','Awaiting Seller','2026-11-29T02:00Z');
 INSERT INTO collection_visit_reports VALUES('V','["SO3","SO4"]','driver','Retry','Shop closed','Pending SM','2026-11-29T03:00Z');`);
 const first=await smApprovalNotifications(db);assert.equal(first.total,14);assert.equal(first.items.length,10);assert.equal(first.items[0].id,'A1');assert.equal(first.counts.Amendment,11);assert.ok(!JSON.stringify(first).includes('DECIDED'));
 const second=await smApprovalNotifications(db,2);assert.equal(second.items.length,4);assert.equal(second.items[3].reference,'SO3, SO4');
 await db.query("UPDATE sales_control_requests SET status='Approved' WHERE id='A1'");assert.equal((await smApprovalNotifications(db)).total,13);
 await assert.rejects(()=>smApprovalNotifications(db,0),/valid approval page/);
 }finally{await db.query('ROLLBACK');await db.end();}
});
