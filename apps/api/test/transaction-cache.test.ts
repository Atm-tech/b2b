import test from 'node:test';
import assert from 'node:assert/strict';
import {runCacheTrackedTransaction} from '../src/transaction-cache.js';
test('read transactions retain cached snapshots; committed writes invalidate only touched tables and rollback publishes nothing',async()=>{
 let committed=false;const dirty:string[]=[];
 const transaction=async(run:any)=>{const result=await run({query:async()=>({rows:[]})});committed=true;return result;};
 const invalidate=(sql:string)=>{assert.equal(committed,true);dirty.push(sql);};
 await runCacheTrackedTransaction(transaction,async db=>{await db.query('SELECT * FROM sales_orders');},invalidate);assert.deepEqual(dirty,[]);
 committed=false;await runCacheTrackedTransaction(transaction,async db=>{await db.query('UPDATE inventory_lots SET quantity_available=1');await db.query('SELECT * FROM products');},invalidate);assert.deepEqual(dirty,['UPDATE inventory_lots SET quantity_available=1']);
 committed=false;dirty.length=0;await assert.rejects(()=>runCacheTrackedTransaction(transaction,async db=>{await db.query('INSERT INTO payments(id) VALUES($1)',['test']);throw Error('rollback');},invalidate),/rollback/);assert.deepEqual(dirty,[]);
});
