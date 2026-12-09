import {deriveRetailTaxonomy} from './product-import.js';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
const marker='catalog-taxonomy:2026-12-09:v1';
export function catalogMetadataPatch(row:Record<string,any>){
 if (/\b(?:TEST|UAT)\b/i.test(String(row.name))||/^(?:test|uat)$/i.test(String(row.division)))return null;
 const next=deriveRetailTaxonomy({name:String(row.name||''),articleName:String(row.article_name||''),itemName:String(row.item_name||''),brand:String(row.brand||'')});
 if(next.division==='General Merchandise'&&row.division&&row.category!=='Articles')return null;
 const patch={sku:String(row.sku),division:next.division,department:next.department,section_name:next.section,category:next.category,sub_category:next.subCategory};
 return Object.entries(patch).some(([key,value])=>key!=='sku'&&String(row[key]||'')!==value)?patch:null;
}
/** Metadata-only, audited and once per version. Never touches identity, prices, stock or closing cutoff. */
export async function reconcileCatalogTaxonomy(db:Db){
 await db.query('SELECT pg_advisory_xact_lock(48291019)');
 if((await db.query('SELECT key FROM settings WHERE key=$1',[marker])).rows.length)return;
 const rows=(await db.query('SELECT sku,name,article_name,item_name,brand,division,department,section_name,category,sub_category FROM products')).rows;
 const patches=rows.map(catalogMetadataPatch).filter(Boolean);
 await db.query(`UPDATE products p SET division=x.division,department=x.department,section_name=x.section_name,category=x.category,sub_category=x.sub_category FROM jsonb_to_recordset($1::jsonb) AS x(sku text,division text,department text,section_name text,category text,sub_category text) WHERE p.sku=x.sku`,[JSON.stringify(patches)]);
 const keys=new Set(patches.map(p=>p!.sku));
 await db.query('INSERT INTO settings(key,value_json) VALUES($1,$2)',[marker,JSON.stringify({at:new Date().toISOString(),count:patches.length,before:rows.filter(row=>keys.has(row.sku)),after:patches})]);
}
