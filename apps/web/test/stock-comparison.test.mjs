import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import ts from 'typescript';
const code=ts.transpileModule(readFileSync(new URL('../src/features/operations/stockFilters.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {filterStock,stockSalesTotals}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('sales comparison matches warehouse and SKU, uses IST, and excludes cancelled/outside dates',()=>{
 const order={warehouseId:'w1',productSku:'a',quantity:3,status:'Booked',createdAt:'2026-11-21T18:30:00Z'};
 const totals=stockSalesTotals([order,{...order,quantity:5,createdAt:'2026-11-21T18:29:59Z'},{...order,status:'Cancelled',quantity:100},{...order,warehouseId:'w2',quantity:7},{...order,productSku:'b',quantity:9},{...order,createdAt:'2026-11-14T18:29:59Z',quantity:200},{...order,createdAt:'2026-11-29T00:00:00Z',quantity:200}], '2026-11-22','2026-11-15','2026-11-28');
 assert.deepEqual(totals.get('["w1","a"]'),{current:3,previous:5});
 assert.deepEqual(totals.get('["w2","a"]'),{current:7,previous:0});
 assert.deepEqual(totals.get('["w1","b"]'),{current:9,previous:0});
});
test('stock combines warehouses before quantity filtering and applies warehouse/brand selection',()=>{
 const snapshot={products:[{sku:'a',name:'Alpha',brand:'Brand',unit:'kg'}],stockSummary:[{productSku:'a',warehouseId:'w1',warehouseName:'One',availableQuantity:4,reservedQuantity:1,blockedQuantity:0},{productSku:'a',warehouseId:'w2',warehouseName:'Two',availableQuantity:8,reservedQuantity:2,blockedQuantity:1}]};
 const filters={search:'alpha',warehouse:'',brand:'brand',state:'available',sort:'az',combined:true,min:'10',max:'',low:10};
 const rows=filterStock(snapshot,filters);assert.equal(rows.length,1);assert.equal(rows[0].available,12);assert.equal(rows[0].reserved,3);assert.equal(rows[0].blocked,1);
 assert.equal(filterStock(snapshot,{...filters,warehouse:'w1'}).length,0);
 assert.equal(filterStock(snapshot,{...filters,brand:'other'}).length,0);
});
