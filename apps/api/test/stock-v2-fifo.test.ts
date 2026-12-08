import test from 'node:test';import assert from 'node:assert/strict';
import {emptyStockV2,applyStockV2} from '../src/stock-v2.js';import {fifoLots} from '../src/stock-v2-fifo.js';
test('FIFO keeps barcode/MRP pools separate and records each receipt split on dispatch',()=>{
 let s=applyStockV2(emptyStockV2(),'variant',{barcode:'001',mrp:10,name:'Article',purchaseRate:5,sellingRate:8},1);s=applyStockV2(s,'variant',{barcode:'001',mrp:12,name:'Article',purchaseRate:6,sellingRate:9},1);const [a,b]=s.variants;
 s=applyStockV2(s,'opening',{basis:'Physical',cutoff:'2026-12-07',lines:[{variantId:a.id,quantity:3},{variantId:b.id,quantity:10}]},1);const opening=s.movements[0];
 s=applyStockV2(s,'order',{side:'Purchase',party:'Supplier',lines:[{variantId:a.id,quantity:5,rate:6}]},1);const po=s.orders[0];s=applyStockV2(s,'receipt',{orderId:po.id,reference:'GRC-01',lines:[{lineId:po.lines[0].id,quantity:5,rate:6,mrp:10}]},2);
 s=applyStockV2(s,'order',{side:'Sales',party:'Customer',lines:[{variantId:a.id,quantity:6,rate:8},{variantId:b.id,quantity:2,rate:9}]},1);const so=s.orders.at(-1)!;s=applyStockV2(s,'dispatch',{orderId:so.id,reference:'D1',lines:so.lines.map(l=>({lineId:l.id,quantity:l.quantity}))},2);
 const dispatch=s.movements.filter(m=>m.kind==='Dispatch');assert.deepEqual(dispatch[0].allocations!.map(a=>[a.sourceMovementId,a.quantity,a.unitCost]),[[opening.id,3,5],[s.movements.find(m=>m.kind==='Receipt')!.id,3,6]]);assert.equal(dispatch[1].allocations!.length,1);assert.equal(fifoLots(s).find(l=>l.variantId===a.id)!.quantity,2);assert.equal(fifoLots(s).find(l=>l.variantId===b.id)!.quantity,8);
 s=applyStockV2(s,'bill',{orderId:so.id,reference:'B1',movementIds:dispatch.map(m=>m.id)},1);s=applyStockV2(s,'return',{movementId:dispatch[0].id,quantity:1},2);s.movements.at(-1)!.condition='Damage';assert.equal(fifoLots(s).filter(l=>l.variantId===a.id).reduce((n,l)=>n+l.quantity,0),2);
});
