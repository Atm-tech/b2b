import {deriveRetailTaxonomy} from './product-import.js';
import {createHash} from 'node:crypto';
import type {StockV2} from './stock-v2.js';

type Product={sku:string;name:string;barcode:string;mrp:number|null;[key:string]:unknown};
type Lot={lot_id:string;product_sku:string;warehouse_id:string;quantity_available:number;quantity_reserved:number;quantity_blocked:number;[key:string]:unknown};
const normalize=(s:string)=>s.trim().replace(/\s+/g,' ').toUpperCase();
export function planLegacyOpening(state:StockV2,products:Product[],lots:Lot[],warehouse:string){
 if(!state.opening?.sourceSha256||!state.opening.sourceFile)throw Error('Verified opening source required.');
 const targets=new Map<string,{sku:string;quantity:number;variants:string[];product:Product;create:boolean}>();
 const names=new Map<string,Set<number>>();for(const v of state.variants){const key=normalize(v.name);if(!names.has(key))names.set(key,new Set());names.get(key)!.add(v.mrp);}
 for(const v of state.variants){
  const opening=state.movements.filter(m=>m.kind==='Opening'&&m.variantId===v.id);if(opening.length!==1)throw Error('Expected one original opening per barcode/MRP.');
  const exact=products.filter(p=>p.barcode===v.barcode&&Number(p.mrp)===v.mrp);
  const byName=products.filter(p=>(normalize(p.sku)===normalize(v.name)||normalize(p.name)===normalize(v.name))&&(!p.barcode||p.barcode===v.barcode)&&(Number(p.mrp)===v.mrp||(!Number(p.mrp)&&names.get(normalize(v.name))!.size===1)));
  const candidates=exact.length?exact:byName;if(candidates.length>1)throw Error('Ambiguous product match: '+v.name+' / '+v.mrp);
  const sku=candidates[0]?.sku||`BC-${v.barcode}-MRP-${Math.round(v.mrp*100)}`;
  if(!candidates.length&&products.some(p=>p.sku===sku))throw Error('Import SKU conflicts with existing product.');
  const target=targets.get(sku);if(target&&Number(target.product.mrp)!==v.mrp)throw Error('Different MRPs cannot share an Old SKU.');
  if(target){target.quantity+=opening[0].quantity;target.variants.push(v.id);}
  else targets.set(sku,{sku,quantity:opening[0].quantity,variants:[v.id],product:{...(candidates[0]||{}),sku,name:candidates[0]?.name||v.name,barcode:candidates[0]?.barcode||'',mrp:v.mrp},create:!candidates.length});
 }
 const rows=[...targets.values()].map(t=>{const existing=lots.filter(l=>l.warehouse_id===warehouse&&l.product_sku===t.sku);const protectedQuantity=existing.reduce((n,l)=>n+Number(l.quantity_reserved)+Number(l.quantity_blocked),0);if(protectedQuantity>t.quantity)throw Error('Reserved/blocked stock exceeds closing: '+t.sku);return {...t,available:t.quantity-protectedQuantity,existing};});
 const quantity=rows.reduce((n,r)=>n+r.quantity,0);if(quantity!==state.opening.sourceQuantity||state.variants.length!==state.opening.sourceRows)throw Error('Opening provenance totals do not match.');
 return {source:state.opening,quantity,variants:state.variants.length,rows};
}

type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
export async function importLegacyOpening(db:Db,warehouse:string,expectedHash:string,apply=false){
 await db.query('SELECT pg_advisory_xact_lock(48291018)');
 await db.query('LOCK TABLE products,inventory_lots IN SHARE ROW EXCLUSIVE MODE');
 await db.query('CREATE TABLE IF NOT EXISTS legacy_stock_history_orders(order_id TEXT PRIMARY KEY,warehouse_id TEXT NOT NULL,product_sku TEXT NOT NULL,source_hash TEXT NOT NULL)');
 await db.query('CREATE TABLE IF NOT EXISTS legacy_stock_baselines(warehouse_id TEXT NOT NULL,product_sku TEXT NOT NULL,cutoff TIMESTAMPTZ NOT NULL,source_hash TEXT NOT NULL,PRIMARY KEY(warehouse_id,product_sku))');
 const marker='legacy-closing:'+warehouse+':'+expectedHash;
 const previous=(await db.query('SELECT value_json FROM settings WHERE key=$1',[marker])).rows[0]?.value_json;
 if(previous){if(apply)await setBaseline(db,warehouse,expectedHash,previous);return {alreadyApplied:true};}
 const state=(await db.query('SELECT state FROM stock_v2_workspaces WHERE warehouse_id=$1 FOR UPDATE',[warehouse])).rows[0]?.state as StockV2;
 if(!state||state.opening?.sourceSha256!==expectedHash)throw Error('Opening file fingerprint differs from the approved source.');
 const products=(await db.query('SELECT * FROM products')).rows as Product[];
 const lots=(await db.query('SELECT * FROM inventory_lots WHERE warehouse_id=$1 FOR UPDATE',[warehouse])).rows as Lot[];
 const plan=planLegacyOpening(state,products,lots,warehouse);
 const summary={source:plan.source,variants:plan.variants,quantity:plan.quantity,products:plan.rows.length,newProducts:plan.rows.filter(r=>r.create).length,existingAvailable:plan.rows.flatMap(r=>r.existing).reduce((n,l)=>n+Number(l.quantity_available),0),available:plan.rows.reduce((n,r)=>n+r.available,0)};
 if(!apply)return summary;
 const audit={...summary,appliedAt:new Date().toISOString(),beforeProducts:products.filter(p=>plan.rows.some(r=>r.sku===p.sku)),beforeLots:lots.filter(l=>plan.rows.some(r=>r.sku===l.product_sku)),mapping:plan.rows.map(r=>({sku:r.sku,variants:r.variants,quantity:r.quantity,created:r.create}))};
 const additions:{id:string;sku:string;quantity:number}[]=[],adjustments:{id:string;quantity:number}[]=[];
 const productRows=plan.rows.map(row=>{const v=state.variants.find(v=>row.variants.includes(v.id))!;return {...deriveRetailTaxonomy({name:row.product.name}),sku:row.sku,name:row.product.name,barcode:v.barcode,mrp:v.mrp,rsp:v.sellingRate,slabs:[{minQuantity:1,purchaseRate:v.purchaseRate}],create:row.create};});
 for(const row of plan.rows){
  const current=row.existing.reduce((n,l)=>n+Number(l.quantity_available),0);let remove=Math.max(0,current-row.available);
  for(const lot of row.existing){if(remove<=0)break;const take=Math.min(Number(lot.quantity_available),remove);if(take>0){adjustments.push({id:lot.lot_id,quantity:Number(lot.quantity_available)-take});remove-=take;}}
  if(row.available>current)additions.push({id:'CLOS-'+createHash('sha256').update(marker+':'+row.sku).digest('hex').slice(0,32),sku:row.sku,quantity:row.available-current});
 }
 await db.query(`INSERT INTO products(sku,name,division,department,section_name,category,sub_category,unit,default_weight_kg,tolerance_kg,tolerance_percent,allowed_warehouse_ids_json,slabs_json,barcode,mrp,rsp,created_by)
 SELECT x.sku,x.name,x.division,x.department,x.section,x.category,x."subCategory",'PCS',0,0,1,jsonb_build_array($2::text),x.slabs,x.barcode,x.mrp,x.rsp,'Closing stock import' FROM jsonb_to_recordset($1::jsonb) AS x(sku text,name text,division text,department text,section text,category text,"subCategory" text,slabs jsonb,barcode text,mrp float,rsp float)`,[JSON.stringify(productRows.filter(r=>r.create)),warehouse]);
 await db.query(`UPDATE products p SET mrp=CASE WHEN COALESCE(p.mrp,0)=0 THEN x.mrp ELSE p.mrp END,allowed_warehouse_ids_json=CASE WHEN p.allowed_warehouse_ids_json ? $2 THEN p.allowed_warehouse_ids_json ELSE p.allowed_warehouse_ids_json || to_jsonb($2::text) END FROM jsonb_to_recordset($1::jsonb) AS x(sku text,mrp float) WHERE p.sku=x.sku`,[JSON.stringify(productRows.filter(r=>!r.create)),warehouse]);
 await db.query(`UPDATE inventory_lots l SET quantity_available=x.quantity FROM jsonb_to_recordset($1::jsonb) AS x(id text,quantity float) WHERE l.lot_id=x.id`,[JSON.stringify(adjustments)]);
 await db.query(`INSERT INTO inventory_lots(lot_id,source_order_id,source_type,warehouse_id,product_sku,quantity_available,quantity_reserved,quantity_blocked,status,created_at) SELECT x.id,$2,'Closing opening',$3,x.sku,x.quantity,0,0,'Available',NOW() FROM jsonb_to_recordset($1::jsonb) AS x(id text,sku text,quantity float)`,[JSON.stringify(additions),marker,warehouse]);
 const actual=(await db.query('SELECT product_sku,SUM(quantity_available+quantity_reserved+quantity_blocked) quantity FROM inventory_lots WHERE warehouse_id=$1 AND product_sku=ANY($2::text[]) GROUP BY product_sku',[warehouse,plan.rows.map(r=>r.sku)])).rows;
 if(plan.rows.some(row=>Math.abs(Number(actual.find(r=>r.product_sku===row.sku)?.quantity||0)-row.quantity)>0.000001))throw Error('Post-import stock reconciliation failed.');
 await db.query('INSERT INTO settings(key,value_json) VALUES($1,$2::jsonb)',[marker,JSON.stringify(audit)]);
 await setBaseline(db,warehouse,expectedHash,audit);
 return {...summary,applied:true};
}

async function setBaseline(db:Db,warehouse:string,hash:string,audit:any){
 if(audit.source?.sourceSha256!==hash||!Number.isFinite(Date.parse(audit.source?.cutoff))||!Array.isArray(audit.mapping))throw Error('Closing baseline audit is invalid.');
 await db.query(`INSERT INTO legacy_stock_baselines(warehouse_id,product_sku,cutoff,source_hash) SELECT $2,x.sku,$3::timestamptz,$4 FROM jsonb_to_recordset($1::jsonb) AS x(sku text) ON CONFLICT(warehouse_id,product_sku) DO NOTHING`,[JSON.stringify(audit.mapping),warehouse,audit.source.cutoff,hash]);
 const historyMarker='legacy-closing:'+warehouse+':'+hash+':reservation-history';
 if(!(await db.query('SELECT key FROM settings WHERE key=$1',[historyMarker])).rows.length){
  await db.query(`INSERT INTO legacy_stock_history_orders(order_id,warehouse_id,product_sku,source_hash) SELECT o.id,o.warehouse_id,o.product_sku,$2 FROM sales_orders o JOIN legacy_stock_baselines b ON b.warehouse_id=o.warehouse_id AND b.product_sku=o.product_sku WHERE b.warehouse_id=$1 AND b.source_hash=$2 AND o.created_at<=b.cutoff ON CONFLICT(order_id) DO NOTHING`,[warehouse,hash]);
  await db.query(`INSERT INTO settings(key,value_json) VALUES($1,jsonb_build_object('capturedAt',NOW(),'sourceHash',$2::text))`,[historyMarker,hash]);
 }

}
