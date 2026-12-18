import test from 'node:test'
import assert from 'node:assert/strict'
import {applyStockV2,emptyStockV2} from '../src/stock-v2.js'
import {applyStockV2Page} from '../src/stock-v2-pages.js'
import {applyPickingAction} from '../src/warehouse-picking.js'
import {initializeBarcodeMrp,assertAvailableCodes,resolveMrpProduct} from '../src/barcode-mrp.js'
import {Pool} from 'pg'
const product={name:'Example',barcode:'00123',additionalBarcodes:[' 00456 ','ALT-7'],mrp:20,purchaseRate:12}
test('all article codes share one variant and scan against one picking line',()=>{
 const state=applyStockV2(emptyStockV2(),'variant',product,1)
 assert.equal(state.variants.length,1)
 const item=state.variants[0]
 assert.deepEqual(item.additionalBarcodes,['00456','ALT-7'])
 const lines=[{...item,sku:item.id,quantity:3}]
 let p:any={picks:{}}
 for(const code of ['00456','ALT-7','00123'])p=applyPickingAction(lines,p,{action:'scan',lineId:item.id,code})
 assert.equal(p.picks[item.id].quantity,3)
 const edited=applyStockV2Page(state,'variant-update',{variantId:item.id,additionalBarcodes:[]},{id:1} as any)
 assert.deepEqual(edited.variants[0].additionalBarcodes,[])
 assert.equal(edited.variants[0].barcode,'00123')
})
test('duplicates are blocked in either position at the same MRP, including bulk import',()=>{
 const s=applyStockV2(emptyStockV2(),'variant',product,1)
 const other={...product,barcode:'00456',additionalBarcodes:[]}
 assert.throws(()=>applyStockV2(s,'variant',other,1),/already exists/)
 assert.throws(()=>applyStockV2(s,'variant',{...product,barcode:'NEW'},1),/already exists/)
 assert.throws(()=>applyStockV2(s,'catalog-import',{lines:[other],reference:'d'},1),/already exists/)
 assert.throws(()=>applyStockV2(s,'variant',{...other,additionalBarcodes:['00456']},1),/different/)
 assert.equal(applyStockV2(s,'variant',{...other,mrp:30},1).variants.length,2)
})
const url=process.env.STOCK_V2_TEST_DATABASE_URL
test('old catalog migration, conflicts and MRP splits retain barcode aliases',{skip:!url},async()=>{
 assert.ok(['localhost','127.0.0.1'].includes(new URL(url!).hostname))
 const pool=new Pool({connectionString:url}),db=await pool.connect()
 try{
 await db.query('BEGIN')
 await db.query('CREATE TEMP TABLE inventory_lots(id text);CREATE TEMP TABLE products(sku text primary key,barcode text,mrp float,created_by text,created_at timestamptz)')
 await initializeBarcodeMrp(db)
 await db.query("INSERT INTO products(sku,barcode,mrp,additional_barcodes) VALUES ('A','00123',20,ARRAY['00456'])")
 await assert.rejects(assertAvailableCodes(db,'B',['00456'],20),/assigned/)
 const sku=await resolveMrpProduct(db,'A',25)
 assert.deepEqual((await db.query('select additional_barcodes from products where sku=$1',[sku])).rows[0].additional_barcodes,['00456'])
 }finally{await db.query('ROLLBACK');db.release();await pool.end()}
})
