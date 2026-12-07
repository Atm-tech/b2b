import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {parseStockClosing} from '../src/stock-v2-closing.js';
import {applyStockV2,emptyStockV2,stockOnHand} from '../src/stock-v2.js';
const header=['ARTICLE NAME','BARCODE','MRP','PUR RATE','CLOS QTY'];
const workbook=(rows:unknown[][],edit?:(s:XLSX.WorkSheet)=>void)=>{const b=XLSX.utils.book_new(),s=XLSX.utils.aoa_to_sheet([header,...rows]);edit?.(s);XLSX.utils.book_append_sheet(b,s,'Closing');return XLSX.write(b,{type:'buffer',bookType:'xlsx'}) as Buffer;};
test('closing keeps two MRP variants, leading-zero barcodes, zero stock and exact purchase-rate precision',()=>{
 const cost=8.154297619047618;const d=parseStockClosing(workbook([['Same article','000123',10,cost,11786],['Same article','000123',12,9.1234567,0]]),'closing.xlsx');assert.equal(d.summary.totalQuantity,11786);assert.equal(d.summary.multipleMrpBarcodes,1);assert.equal(d.summary.variants,2);assert.equal(d.items[0].purchaseRate,cost);assert.equal(d.items[0].sellingRate,8.4);assert.equal(d.items[0].barcode,'000123');
 let s=applyStockV2(emptyStockV2(),'catalog-import',{reference:'TEST',lines:d.items},1);assert.equal(s.variants[0].purchaseRate,cost);s=applyStockV2(s,'opening',{basis:'Physical',cutoff:'2026-12-07T12:00:00+05:30',lines:d.items.map((r,i)=>({variantId:s.variants[i].id,quantity:r.quantity}))},1);assert.equal(stockOnHand(s,s.variants[0].id),11786);assert.equal(stockOnHand(s,s.variants[1].id),0);
 const belowCost=applyStockV2(s,'order',{side:'Sales',party:'Customer',lines:[{variantId:s.variants[0].id,quantity:1,rate:1}]},1);assert.equal(belowCost.orders[0].lines[0].rate,1,'the +3% reference is not a price blocker');
});
test('closing rejects repeated Barcode/MRP, negative quantities and cached formula values',()=>{
 assert.throws(()=>parseStockClosing(workbook([['A','001',10,7,1],['B','001',10,8,2]]),'x.xlsx'),/duplicate/);
 assert.throws(()=>parseStockClosing(workbook([['A','001',10,7,-1]]),'x.xlsx'),/invalid CLOS QTY/);
 assert.throws(()=>parseStockClosing(workbook([['A','001',10,7,1]],s=>{s.E2.f='1+0';}),'x.xlsx'),/formula/);
});
