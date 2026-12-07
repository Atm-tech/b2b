import {readFile,mkdir,writeFile,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Pool} from 'pg';
import {parseStockClosing} from '../apps/api/src/stock-v2-closing.js';
import {applyStockV2,emptyStockV2,stockOnHand,type StockV2} from '../apps/api/src/stock-v2.js';
import {initializeStockV2} from '../apps/api/src/stock-v2-routes.js';

// Deliberately never loads .env: the regular workspace is also linked to a remote DB.
async function main(){
 const args=process.argv.slice(2),arg=(key:string)=>{const i=args.indexOf(key);return i>=0?args[i+1]:undefined;};
 const source=arg('--file'),warehouse=arg('--warehouse'),apply=args.includes('--apply');if(!source)throw Error('Supply --file <closing.xlsx> [--warehouse ID --apply].');
 const bytes=await readFile(source),dataset=parseStockClosing(bytes,path.basename(source));const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
 const archive=path.join(root,'.local','stock-v2-intake',dataset.sha256);await mkdir(archive,{recursive:true});await copyFile(source,path.join(archive,'source.xlsx'));await writeFile(path.join(archive,'dataset.json'),JSON.stringify(dataset,null,2));
 if(!apply){console.log(JSON.stringify({staged:true,databaseModified:false,archive,...dataset.summary},null,2));return;}
 if(!warehouse)throw Error('Choose the source warehouse with --warehouse. Never copy the full closing into multiple warehouses.');
 const connectionString=process.env.STOCK_LOCAL_DATABASE_URL||'postgresql://aapoorti_app:aapoorti123@127.0.0.1:5432/aapoorti_b2b';const target=new URL(connectionString);if(!['localhost','127.0.0.1','[::1]','::1'].includes(target.hostname))throw Error('Closing initialization is local-only. Remote database refused.');
 const pool=new Pool({connectionString,connectionTimeoutMillis:5000});const db=await pool.connect();
 try{await db.query('BEGIN');await db.query("SELECT pg_advisory_xact_lock(hashtext('stock-v2-closing:'||$1))",[warehouse]);await initializeStockV2(db);
  let wh=(await db.query('SELECT id,name FROM warehouses WHERE lower(id)=lower($1) OR lower(name)=lower($1)',[warehouse])).rows;if(!wh.length&&args.includes('--create-warehouse'))wh=(await db.query("INSERT INTO warehouses(id,name,city,type) VALUES($1,$2,'Bhopal','Warehouse') RETURNING id,name",[warehouse,arg('--warehouse-name')||warehouse])).rows;if(wh.length!==1)throw Error('Warehouse not found or ambiguous. Supply its exact ID.');
  const warehouseId=wh[0].id,admin=(await db.query("SELECT id FROM users WHERE active=TRUE AND (role='Admin' OR roles_json ? 'Admin') ORDER BY id LIMIT 1")).rows[0];if(!admin)throw Error('No active local administrator exists.');
  await db.query('INSERT INTO stock_v2_workspaces(warehouse_id,state) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING',[warehouseId,JSON.stringify(emptyStockV2())]);
  const existing=(await db.query('SELECT state,revision FROM stock_v2_workspaces WHERE warehouse_id=$1 FOR UPDATE',[warehouseId])).rows[0];let s=existing.state as StockV2;
  if(s.opening){if(s.opening.sourceSha256!==dataset.sha256)throw Error('This warehouse already has a different opening. Existing stock was not replaced.');console.log(JSON.stringify({alreadyInitialized:true,warehouse:wh[0],...dataset.summary}));await db.query('ROLLBACK');return;}
  if(s.orders.length||s.movements.length||s.bills.length||s.payments.length||s.stockRequests?.length)throw Error('New operations already exist in this warehouse. Reconcile them before initializing stock.');
  await writeFile(path.join(archive,`${warehouseId}-before-${Date.now()}.json`),JSON.stringify(existing,null,2),{flag:'wx'});
  const actor=Number(admin.id);for(const item of dataset.items){const found=s.variants.find(v=>v.barcode===item.barcode&&v.mrp===item.mrp);if(found){found.name=item.name;found.purchaseRate=item.purchaseRate;found.sellingRate=item.sellingRate;}}
  const additions=dataset.items.filter(item=>!s.variants.some(v=>v.barcode===item.barcode&&v.mrp===item.mrp));if(additions.length)s=applyStockV2(s,'catalog-import',{reference:`closing-${dataset.sha256}`,lines:additions},actor);
  const cutoff=arg('--cutoff')||new Date().toISOString();s=applyStockV2(s,'opening',{cutoff,basis:'Physical',lines:dataset.items.map(item=>({variantId:s.variants.find(v=>v.barcode===item.barcode&&v.mrp===item.mrp)!.id,quantity:item.quantity}))},actor);
  s.opening={...s.opening!,sourceFile:dataset.sourceFile,sourceSha256:dataset.sha256,sourceQuantity:dataset.summary.totalQuantity,sourceRows:dataset.items.length};
  for(const item of dataset.items){const v=s.variants.find(v=>v.barcode===item.barcode&&v.mrp===item.mrp)!;if(stockOnHand(s,v.id)!==item.quantity||v.purchaseRate!==item.purchaseRate)throw Error(`Source reconciliation failed for ${item.barcode}, MRP ${item.mrp}.`);}
  await db.query('UPDATE stock_v2_workspaces SET state=$2::jsonb,revision=revision+1 WHERE warehouse_id=$1',[warehouseId,JSON.stringify(s)]);await db.query('COMMIT');
  await writeFile(path.join(archive,`${warehouseId}-result.json`),JSON.stringify({warehouse:wh[0],opening:s.opening,...dataset.summary},null,2));console.log(JSON.stringify({initialized:true,localOnly:true,warehouse:wh[0],archive,...dataset.summary},null,2));
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();await pool.end();}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Closing initialization failed.');process.exitCode=1;});
