type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
/** MOQ/name refreshes cannot relabel an already identified MRP or apply another pack's sale price. */
export async function syncCatalogPricing(db:Db,names:string[],quantities:number[],salePrices:number[],mrps:number[],aliases:string[]){
 return db.query(`WITH product_keys AS MATERIALIZED (
 SELECT sku,REGEXP_REPLACE(UPPER(sku),'[^A-Z0-9]+','','g') sku_key,
 REGEXP_REPLACE(UPPER(COALESCE(NULLIF(article_name,''),name)),'[^A-Z0-9]+','','g') name_key FROM products
 ), source AS MATERIALIZED (
 SELECT article_name,minimum_quantity,sale_price,mrp,product_sku,REGEXP_REPLACE(UPPER(article_name),'[^A-Z0-9]+','','g') article_key
 FROM UNNEST($1::text[],$2::float[],$3::float[],$4::float[],$5::text[]) AS s(article_name,minimum_quantity,sale_price,mrp,product_sku)
 ) UPDATE products product SET minimum_order_quantity=source.minimum_quantity,
 rsp=CASE WHEN COALESCE(product.mrp,0)>0 AND product.mrp IS DISTINCT FROM source.mrp THEN product.rsp ELSE source.sale_price END,
 mrp=CASE WHEN COALESCE(product.mrp,0)>0 THEN product.mrp ELSE source.mrp END,whatsapp_catalog_enabled=TRUE
 FROM source,product_keys keys WHERE product.sku=keys.sku AND
 ((source.product_sku<>'' AND keys.sku=source.product_sku) OR keys.sku_key=source.article_key OR keys.name_key=source.article_key)
 RETURNING product.sku`,[names,quantities,salePrices,mrps,aliases]);
}
export async function initializeBarcodeMrp(db:Db){await db.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS additional_barcodes text[] NOT NULL DEFAULT ARRAY[]::text[];ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS receipt_reference TEXT;ALTER TABLE inventory_lots ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;ALTER TABLE inventory_lots ALTER COLUMN received_at SET DEFAULT NOW();CREATE UNIQUE INDEX IF NOT EXISTS products_barcode_mrp_identity ON products(barcode,mrp) WHERE barcode<>'' AND mrp>0`);}
export async function assertAvailableCodes(db:Db,sku:string,codes:string[],mrp:number){
 if(!codes.length)return;
 const other=(await db.query('SELECT sku FROM products WHERE sku<>$1 AND COALESCE(mrp,0)=$2 AND (barcode=ANY($3::text[]) OR additional_barcodes && $3::text[]) LIMIT 1',[sku,mrp,codes])).rows[0];
 if(other)throw Error('Barcode and MRP already assigned to '+other.sku+'.');
}
export async function resolveMrpProduct(db:Db,sku:string,mrp:number){
 if(!Number.isFinite(mrp)||mrp<=0||Math.abs(mrp*100-Math.round(mrp*100))>1e-6)throw Error('MRP must be positive with at most two decimals.');
 await db.query('SELECT pg_advisory_xact_lock(48291018)');
 const p=(await db.query('SELECT * FROM products WHERE sku=$1 FOR UPDATE',[sku])).rows[0];if(!p)throw Error('Product not found.');
 if(Number(p.mrp)===mrp)return sku;
 if(!Number(p.mrp)){if(p.barcode)await assertAvailableCodes(db,sku,[p.barcode,...(p.additional_barcodes||[])],mrp);await db.query('UPDATE products SET mrp=$2 WHERE sku=$1',[sku,mrp]);return sku;}
 if(!p.barcode)throw Error('Add the product barcode before receiving or ordering a different MRP.');
 const matches=(await db.query('SELECT sku FROM products WHERE (barcode=ANY($1::text[]) OR additional_barcodes && $1::text[]) AND mrp=$2',[ [p.barcode,...(p.additional_barcodes||[])],mrp])).rows;if(matches.length>1)throw Error('Duplicate barcode/MRP products need reconciliation.');if(matches[0])return matches[0].sku as string;
 const target=`BC-${p.barcode}-MRP-${Math.round(mrp*100)}`;
 await db.query(`INSERT INTO products SELECT (jsonb_populate_record(NULL::products,to_jsonb(p)||jsonb_build_object('sku',$2::text,'mrp',$3::float,'created_at',NOW(),'created_by','Barcode / MRP split'))).* FROM products p WHERE p.sku=$1 ON CONFLICT(sku) DO NOTHING`,[sku,target,mrp]);
 const created=(await db.query('SELECT barcode,mrp FROM products WHERE sku=$1',[target])).rows[0];if(created?.barcode!==p.barcode||Number(created.mrp)!==mrp)throw Error('Barcode/MRP SKU conflicts with another product.');return target;
}
