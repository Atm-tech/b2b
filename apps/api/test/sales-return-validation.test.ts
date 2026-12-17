import test from 'node:test';import assert from 'node:assert/strict';import {Pool} from 'pg';import {salesReturnStock,validateLinkedSalesReturn} from '../src/sales-return-validation.js';
const actor={id:1,username:'s1',role:'Sales',roles:['Sales']} as any;
const payload=(quantity=4)=>({mode:'Adhoc',linkedOrderId:'SO1',shopId:'P1',warehouseId:'W1',lines:[{linkedOrderLineId:'L1',productSku:'SKU',quantity,rate:10,reason:'Other'}]});
test('linked returns reject wrong owner, duplicates, invalid values and cumulative excess',async()=>{
const source={id:'L1',cart_id:'SO1',salesman_id:1,shop_id:'P1',warehouse_id:'W1',product_sku:'SKU',quantity:10,rate:10,status:'Delivered'};const c={query:async(sql:string)=>({rows:sql.includes('FROM sales_orders')?[source]:[{quantity:6}]})} as any;
await validateLinkedSalesReturn(c,payload(),actor);await assert.rejects(()=>validateLinkedSalesReturn(c,payload(5),actor),/remaining/);await assert.rejects(()=>validateLinkedSalesReturn(c,payload(NaN),actor),/valid/);await assert.rejects(()=>validateLinkedSalesReturn(c,payload(),{...actor,id:2}),/own/);await assert.rejects(()=>validateLinkedSalesReturn(c,{...payload(),lines:[...payload().lines,...payload().lines]},actor),/once/);await assert.rejects(()=>validateLinkedSalesReturn(c,{...payload(),warehouseId:'W2'},actor),/match/);await assert.rejects(()=>validateLinkedSalesReturn(c,{...payload(),mode:'Planned'},actor),/own/);await assert.rejects(()=>validateLinkedSalesReturn(c,{...payload(),lines:[{...payload().lines[0],rate:20}]},actor),/original/);source.status='Cancelled';await assert.rejects(()=>validateLinkedSalesReturn(c,payload(),actor),/Cancelled/);
});
const url=process.env.SALES_RETURNS_TEST_DATABASE_URL;
test('local PostgreSQL: prior partial returns cap a full remaining return',{skip:!url},async()=>{
const target=new URL(url!);assert.ok(['127.0.0.1','localhost'].includes(target.hostname));const pool=new Pool({connectionString:url});const c=await pool.connect();
try{await c.query('BEGIN');await c.query(`CREATE TEMP TABLE sales_orders(id TEXT,cart_id TEXT,salesman_id BIGINT,shop_id TEXT,warehouse_id TEXT,product_sku TEXT,quantity DOUBLE PRECISION,rate DOUBLE PRECISION,status TEXT) ON COMMIT DROP;CREATE TEMP TABLE sales_returns(linked_order_line_id TEXT,quantity DOUBLE PRECISION) ON COMMIT DROP;INSERT INTO sales_orders VALUES('L1','SO1',1,'P1','W1','SKU',10,10,'Delivered');INSERT INTO sales_returns VALUES('L1',6);`);await validateLinkedSalesReturn(c,payload(4),actor);await assert.rejects(()=>validateLinkedSalesReturn(c,payload(5),actor),/remaining/);await c.query("INSERT INTO sales_returns VALUES('L1',4)");await assert.rejects(()=>validateLinkedSalesReturn(c,payload(1),actor),/remaining.*0/);
}finally{await c.query('ROLLBACK');c.release();await pool.end();}
});

test('direct return lots keep damaged and expired quantities separate from saleable stock',()=>{
 assert.deepEqual(salesReturnStock('Normal',3),{condition:'Normal',available:3,blocked:0,status:'Available'});
 for(const condition of ['Damage','Expired']){
  assert.deepEqual(salesReturnStock(condition,3),{condition,available:0,blocked:3,status:'Blocked'});
 }
 assert.equal(salesReturnStock('Wrong Item',2).available,2);
 assert.throws(()=>salesReturnStock('Unknown',1),/valid return reason/);
});
