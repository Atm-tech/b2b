import 'dotenv/config';import {createHash} from 'node:crypto';import {Pool} from 'pg';
const hash='2dabe9ed331b1ee285a8bf5cbf938a2f1675edc6516fcf553da0f61c8615dc80',warehouse='C21',key='legacy-barcode-split:'+warehouse+':'+hash;
const p=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='require'?{rejectUnauthorized:false}:undefined}),c=await p.connect();
try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(48291018)');await c.query('LOCK TABLE products,inventory_lots IN SHARE ROW EXCLUSIVE MODE');
if((await c.query('SELECT key FROM settings WHERE key=$1',[key])).rows.length){console.log('Barcode split already applied.');}
else{
 const audit=(await c.query('SELECT value_json FROM settings WHERE key=$1',['legacy-closing:'+warehouse+':'+hash])).rows[0]?.value_json,state=(await c.query('SELECT state FROM stock_v2_workspaces WHERE warehouse_id=$1',[warehouse])).rows[0]?.state;
 if(audit?.source?.sourceSha256!==hash||state?.opening?.sourceSha256!==hash)throw Error('Verified source audit required.');
 const before:any[]=[],mapping:any[]=[],updates:any[]=[];
 const products=(await c.query('SELECT * FROM products WHERE sku=ANY($1::text[]) FOR UPDATE',[audit.mapping.map((r:any)=>r.sku)])).rows;
 for(const row of audit.mapping){const variants=row.variants.map((id:string)=>state.variants.find((v:any)=>v.id===id));if(variants.some((v:any)=>!v))throw Error('Source variant missing.');
  const product=products.find(p=>p.sku===row.sku);if(!product)throw Error('Old product missing.');
  const primary=variants[0];if(product.barcode&&product.barcode!==primary.barcode)throw Error('Barcode changed since import: '+row.sku);
  before.push({product});updates.push({sku:row.sku,barcode:primary.barcode});const changedMrp=Number(product.mrp)!==Number(primary.mrp);if(!changedMrp)mapping.push({variantId:primary.id,sku:row.sku});
  if(variants.length===1&&!changedMrp)continue;
  const lots=(await c.query('SELECT * FROM inventory_lots WHERE warehouse_id=$1 AND product_sku=$2 ORDER BY created_at,lot_id FOR UPDATE',[warehouse,row.sku])).rows;
  const quantity=lots.reduce((n:number,l:any)=>n+Number(l.quantity_available)+Number(l.quantity_reserved)+Number(l.quantity_blocked),0);
  if(Math.abs(quantity-row.quantity)>1e-8)throw Error('Stock moved since closing; review this barcode split first: '+row.sku);
  before.push({sku:row.sku,lots:structuredClone(lots)});
  for(const v of variants.slice(changedMrp?0:1)){
   const opening=state.movements.find((m:any)=>m.kind==='Opening'&&m.variantId===v.id);if(!opening)throw Error('Opening row missing.');
   const canonical=`BC-${v.barcode}-MRP-${Math.round(v.mrp*100)}`;
   const matches=(await c.query('SELECT sku FROM products WHERE barcode=$1 AND mrp=$2',[v.barcode,v.mrp])).rows;if(matches.length>1)throw Error('Duplicate target barcode/MRP.');
   let sku=matches[0]?.sku||canonical;
   if(!matches.length&&(await c.query('SELECT sku FROM products WHERE sku=$1',[sku])).rows.length)sku=canonical+'-OPEN';
   if(!matches.length)await c.query(`INSERT INTO products SELECT (jsonb_populate_record(NULL::products,to_jsonb(p)||jsonb_build_object('sku',$2::text,'barcode',$3::text,'mrp',$4::float,'slabs_json',$5::jsonb,'created_at',NOW(),'created_by','Opening barcode split'))).* FROM products p WHERE p.sku=$1`,[row.sku,sku,v.barcode,v.mrp,JSON.stringify([{minQuantity:1,purchaseRate:v.purchaseRate}])]);
   let remaining=Number(opening.quantity);for(const lot of lots){const move=Math.min(Number(lot.quantity_available),remaining);if(move>0){await c.query('UPDATE inventory_lots SET quantity_available=quantity_available-$2 WHERE lot_id=$1',[lot.lot_id,move]);lot.quantity_available-=move;remaining-=move;}if(remaining<=1e-8)break;}
   if(remaining>1e-8)throw Error('Reserved or blocked quantity prevents this barcode split.');
   if(opening.quantity>0)await c.query(`INSERT INTO inventory_lots(lot_id,source_order_id,source_type,warehouse_id,product_sku,quantity_available,quantity_reserved,quantity_blocked,status,created_at) VALUES($1,$2,'Closing barcode split',$3,$4,$5,0,0,'Available',$6)`,['SPLIT-'+createHash('sha256').update(key+sku).digest('hex').slice(0,32),key,warehouse,sku,opening.quantity,audit.source.cutoff]);
   await c.query('INSERT INTO legacy_stock_baselines(warehouse_id,product_sku,cutoff,source_hash) VALUES($1,$2,$3,$4) ON CONFLICT(warehouse_id,product_sku) DO NOTHING',[warehouse,sku,audit.source.cutoff,hash]);mapping.push({variantId:v.id,sku});
  }
 }
 await c.query('UPDATE products p SET barcode=x.barcode FROM jsonb_to_recordset($1::jsonb) AS x(sku text,barcode text) WHERE p.sku=x.sku',[JSON.stringify(updates)]);
 const checks=(await c.query(`SELECT p.sku,p.barcode,p.mrp,COALESCE(SUM(l.quantity_available+l.quantity_reserved+l.quantity_blocked),0) quantity FROM products p LEFT JOIN inventory_lots l ON l.product_sku=p.sku AND l.warehouse_id=$1 WHERE p.sku=ANY($2::text[]) GROUP BY p.sku`,[warehouse,mapping.map(r=>r.sku)])).rows;
 for(const m of mapping){const v=state.variants.find((v:any)=>v.id===m.variantId),r=checks.find(r=>r.sku===m.sku);if(!r||r.barcode!==v.barcode||Number(r.mrp)!==v.mrp)throw Error('Barcode/MRP reconciliation failed: '+JSON.stringify({sku:m.sku,expectedBarcode:v.barcode,actualBarcode:r?.barcode,expectedMrp:v.mrp,actualMrp:r?.mrp}));}
 await c.query('INSERT INTO settings(key,value_json) VALUES($1,$2::jsonb)',[key,JSON.stringify({appliedAt:new Date().toISOString(),sourceHash:hash,before,mapping})]);console.log(JSON.stringify({mappedVariants:mapping.length,splitProducts:audit.mapping.filter((r:any)=>r.variants.length>1).length,sourceQuantity:audit.quantity}));
}
await c.query(process.argv.includes('--apply')?'COMMIT':'ROLLBACK');
}catch(e){await c.query('ROLLBACK');console.error(e instanceof Error?e.message:e);process.exitCode=1;}finally{c.release();await p.end();}
