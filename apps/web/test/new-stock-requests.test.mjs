import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/features/stock-v2/stockCatalog.ts',import.meta.url),'utf8');
const exports={};new Function('exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);
const {stockFirstCatalog,reconcileStockRequests}=exports;
test('B2B catalog ranks stocked articles first and pages at ten without hiding out-of-stock items',()=>{
 const variants=Array.from({length:15},(_,i)=>({id:String(i),name:`Article ${String(i).padStart(2,'0')}`,barcode:`000${i}`,mrp:100}));const stock=variants.map((v,i)=>({variantId:v.id,available:i>=4?100:0}));const sorted=stockFirstCatalog(variants,stock);assert.equal(sorted.length,15);assert.ok(sorted.slice(0,10).every(v=>Number(v.id)>=4));assert.equal(sorted.slice(10).length,5);assert.deepEqual(sorted.slice(-4).map(v=>v.id),['0','1','2','3']);assert.equal(stockFirstCatalog(variants,stock,'0000')[0].id,'0','out-of-stock barcode remains searchable');
});
test('SM approval puts 1000 into the cart; decline leaves the stocked 100 and retains other lines',()=>{
 const editor={module:'Sales',action:'',values:{cartId:'C'},lines:[{variantId:'A',cartLineId:'L',quantity:'100',requestedQuantity:'1000'},{variantId:'B',quantity:'5'}],selected:[],importName:''};const request={id:'R',cartId:'C',cartLineId:'L',variantId:'A',requestedTotal:1000,availableAtRequest:100,shortageQuantity:900,status:'Pending'};
 assert.equal(reconcileStockRequests(editor,[request]),editor);const approved=reconcileStockRequests(editor,[{...request,status:'Approved'}]);assert.equal(approved.lines[0].quantity,'1000');assert.equal(approved.lines[0].stockRequestId,'R');assert.equal(approved.lines[1],editor.lines[1]);const rejected=reconcileStockRequests(approved,[{...request,status:'Rejected'}]);assert.equal(rejected.lines[0].quantity,'100');assert.equal(rejected.lines[0].stockRequestId,'');assert.equal(rejected.lines[1].quantity,'5');
 const retried=reconcileStockRequests(editor,[{...request,status:'Rejected'},{...request,id:'R2',status:'Approved'}]);assert.equal(retried.lines[0].stockRequestId,'R2','latest retry wins over an older decline');
 assert.equal(reconcileStockRequests({...editor,values:{cartId:'OTHER'}},[{...request,status:'Approved'}]).lines[0].quantity,'100');
});
