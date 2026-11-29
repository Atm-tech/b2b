import {randomUUID} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { initializeSpecialPrices,publishSpecialPrice,listSpecialPrices,stopSpecialPrice,validateSpecialPrice } from '../src/sales-special-prices.js';
const url=process.env.SALES_SPECIAL_TEST_DATABASE_URL;
test('isolated special prices: SM publication, targeting, expiry, stop and exact booking price',{skip:!url},async()=>{
 const parsed=new URL(url!);assert.ok(['localhost','127.0.0.1'].includes(parsed.hostname)&&parsed.pathname.includes('_test'));
 const p=new Pool({connectionString:url,ssl:false});const c=await p.connect();
 const person=(id:number,username:string)=>({id,username,role:'Sales' as const,roles:['Sales' as const]});const sm=person(5,'sm'),s1=person(1,'s1'),s2=person(2,'s2');
 const offer={productSku:'QA',title:'Weekend special',specialRate:8.25,targetIds:[1],expiresAt:new Date(Date.now()+3600000).toISOString()};
 try{await c.query('BEGIN');const schema='qa_'+randomUUID().replaceAll('-','');await c.query(`CREATE SCHEMA ${schema}`);await c.query(`SET LOCAL search_path TO ${schema}`);await c.query('CREATE TABLE IF NOT EXISTS users(id BIGINT,username TEXT,active BOOLEAN);CREATE TABLE IF NOT EXISTS products(sku TEXT,name TEXT);CREATE TABLE IF NOT EXISTS sales_control_events(id UUID,actor_id BIGINT,actor_username TEXT,action TEXT,target TEXT,payload JSONB)');await initializeSpecialPrices(c);await c.query('TRUNCATE users,products,sales_special_prices,sales_control_events');await c.query("INSERT INTO users VALUES(1,'s1',TRUE),(2,'s2',TRUE),(5,'sm',TRUE);INSERT INTO products VALUES('QA','Test product')");
  await assert.rejects(()=>publishSpecialPrice(c,s1,offer),/Only SM/);
  await assert.rejects(()=>publishSpecialPrice(c,sm,{...offer,targetIds:[99]}),/active managed/);
  await assert.rejects(()=>publishSpecialPrice(c,sm,{...offer,specialRate:8.255}),/two decimals/);
  await assert.rejects(()=>publishSpecialPrice(c,sm,{...offer,expiresAt:'2020-01-01'}),/future validity/);
  const {id}=await publishSpecialPrice(c,sm,offer);assert.equal((await listSpecialPrices(c,s1)).length,1);assert.equal((await listSpecialPrices(c,s2)).length,0);assert.equal((await listSpecialPrices(c,sm)).length,1);
  assert.equal((await validateSpecialPrice(c,s1,id,'QA',8.25,8.25))?.rate,8.25);
  await assert.rejects(()=>validateSpecialPrice(c,s2,id,'QA',8.25,8.25),/not assigned/);
  await assert.rejects(()=>validateSpecialPrice(c,s1,id,'OTHER',8.25,8.25),/not assigned/);
  await assert.rejects(()=>validateSpecialPrice(c,s1,id,'QA',8,8),/exact SM/);
  await assert.rejects(()=>validateSpecialPrice(c,s1,id,'QA',8.25,7),/CD\/TOD/);
  await c.query("UPDATE sales_special_prices SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1",[id]);assert.equal((await listSpecialPrices(c,s1)).length,0);await assert.rejects(()=>validateSpecialPrice(c,s1,id,'QA',8.25,8.25),/expired/);
  const all=await publishSpecialPrice(c,sm,{...offer,targetIds:[]});assert.equal((await listSpecialPrices(c,s2)).length,1);await assert.rejects(()=>stopSpecialPrice(c,s1,all.id),/Only SM/);await stopSpecialPrice(c,sm,all.id);assert.equal((await listSpecialPrices(c,s2)).length,0);await assert.rejects(()=>validateSpecialPrice(c,s1,all.id,'QA',8.25,8.25),/stopped/);
 }finally{await c.query('ROLLBACK');c.release();await p.end();}
});
