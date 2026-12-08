type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
export async function initializeBarcodeMrp(db:Db){await db.query(`ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS receipt_reference TEXT;ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;ALTER TABLE inventory_lots ALTER COLUMN received_at SET DEFAULT NOW();CREATE UNIQUE INDEX IF NOT EXISTS products_barcode_mrp_identity ON products(barcode,mrp) WHERE barcode<>'' AND mrp>0`);}
export async function resolveMrpProduct(db:Db,sku:string,mrp:number){
 if(!Number.isFinite(mrp)||mrp<=0||Math.abs(mrp*100-Math.round(mrp*100))>1e-6)throw Error('MRP must be positive with at most two decimals.');
 await db.query('SELECT pg_advisory_xact_lock(48291018)');
 const p=(await db.query('SELECT * FROM products WHERE sku=$1 FOR UPDATE',[sku])).rows[0];if(!p)throw Error('Product not found.');
 if(Number(p.mrp)===mrp)return sku;
 if(!Number(p.mrp)){await db.query('UPDATE products SET mrp=$2 WHERE sku=$1',[sku,mrp]);return sku;}
 if(!p.barcode)throw Error('Add the product barcode before receiving or ordering a different MRP.');
 const matches=(await db.query('SELECT sku FROM products WHERE barcode=$1 AND mrp=$2',[p.barcode,mrp])).rows;if(matches.length>1)throw Error('Duplicate barcode/MRP products need reconciliation.');if(matches[0])return matches[0].sku as string;
 const target=`BC-${p.barcode}-MRP-${Math.round(mrp*100)}`;
 await db.query(`INSERT INTO products SELECT (jsonb_populate_record(NULL::products,to_jsonb(p)||jsonb_build_object('sku',$2::text,'mrp',$3::float,'created_at',NOW(),'created_by','Barcode / MRP split'))).* FROM products p WHERE p.sku=$1 ON CONFLICT(sku) DO NOTHING`,[sku,target,mrp]);
 const created=(await db.query('SELECT barcode,mrp FROM products WHERE sku=$1',[target])).rows[0];if(created?.barcode!==p.barcode||Number(created.mrp)!==mrp)throw Error('Barcode/MRP SKU conflicts with another product.');return target;
}
