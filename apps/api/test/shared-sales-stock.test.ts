import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';import {randomUUID} from 'node:crypto';import {readFileSync} from 'node:fs';import ts from 'typescript';
import {isStockControlledSalesAccount,isSalesTeamManager} from '@aapoorti-b2b/domain';
import {createSalesControlsRouter} from '../src/sales-controls-routes.js';import {prepareHeldCheckout} from '../src/sales-controls.js';
const user={id:5,username:'s',role:'Sales',roles:['Sales'],active:true} as any;
test('shared s can reserve available stock; shortage, missing reservation and another owner remain blocked',async()=>{
 const holds=new Map<string,any>();const db={query:async(sql:string,args:any[]=[])=>{
 if(sql.includes('SELECT * FROM sales_cart_holds'))return {rows:holds.has(args[0])?[holds.get(args[0])]:[]};
 if(sql.includes('allowed_warehouse_ids_json'))return {rows:[{allowed_warehouse_ids_json:['W']}]};
 if(sql.includes('AS available'))return {rows:[{available:Math.max(0,5-[...holds.values()].filter(h=>h.state==='Draft'&&h.id!==args[2]).reduce((n,h)=>n+h.lines[0].quantity,0))}]};
 if(sql.startsWith('INSERT INTO sales_cart_holds')){const current=holds.get(args[0]);const row={id:args[0],owner_id:args[1],lines:JSON.parse(args[2]),version:(current?.version||0)+1,state:'Draft',expires_at:new Date(Date.now()+60000).toISOString()};holds.set(row.id,row);return {rows:[row]};}
 if(sql.includes("SET state='Converting'")){holds.get(args[0]).state='Converting';return {rows:[]};}
 return {rows:[]};}};
 const app=express();app.use(express.json());app.use(createSalesControlsRouter({getUser:async token=>token==='s'?user:token==='legacy'?{...user,username:'unrelated'}:null,transaction:async run=>run(db as any)}));const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const base='http://127.0.0.1:'+(server.address() as any).port;
 try{assert.equal((await fetch(base+'/policy',{headers:{authorization:'Bearer s'}})).status,200);assert.equal((await fetch(base+'/policy',{headers:{authorization:'Bearer legacy'}})).status,403);
 const id=randomUUID(),line=(quantity:number)=>[{warehouseId:'W',productSku:'SKU',quantity}];const reserve=(quantity:number,version?:number)=>fetch(base+'/carts/'+id,{method:'PUT',headers:{authorization:'Bearer s','content-type':'application/json'},body:JSON.stringify({lines:line(quantity),version,allowProbationarySale:true})});
 assert.equal((await reserve(6)).status,409);assert.equal(holds.size,0);assert.equal((await reserve(3)).status,200);assert.equal((await reserve(4,0)).status,409);assert.equal((await reserve(6,1)).status,409);assert.equal(holds.get(id).lines[0].quantity,3);
 await assert.rejects(prepareHeldCheckout(db as any,user,undefined,line(3)),/reservation expired/);await assert.rejects(prepareHeldCheckout(db as any,{...user,id:99},id,line(3)),/reservation expired/);await assert.rejects(prepareHeldCheckout(db as any,user,id,line(4)),/do not match/);assert.equal(await prepareHeldCheckout(db as any,user,id,line(3)),false);assert.equal(holds.get(id).state,'Converting');
 }finally{await new Promise<void>(r=>server.close(()=>r()));}
});
const source=ts.createSourceFile('db.ts',readFileSync(new URL('../src/db.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);const code=(name:string)=>ts.transpileModule(source.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text===name)!.getText(source).replace('export async','async'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
test('shared s cannot bypass reservations through direct booking or bypass update stock with a client flag',async()=>{
 const create=new Function('ready','isStockControlledSalesAccount',code('createSalesOrder')+';return createSalesOrder;')(Promise.resolve(),isStockControlledSalesAccount);await assert.rejects(create({},user),/reserved sales cart/);
 const row={id:'L1',warehouse_id:'W',product_sku:'SKU',quantity:2,status:'Booked'},mutations:string[]=[];const client={query:async(sql:string)=>{if(/^(UPDATE|INSERT|DELETE)/.test(sql))mutations.push(sql);return {rows:[]};}};
 const deps={ready:Promise.resolve(),assertSalesOrderEditable:async()=>({lines:[row],publicOrderId:'SO1'}),mapSettings:async()=>({}),withTransaction:async(fn:any)=>fn(client),lockSalesStock:async()=>{},assertNoPackingHold:async()=>{},stringValue:String,numberValue:Number,one:async()=>({qty:100}),salesAvailable:async()=>0,strictStockMode:()=>false,isStockControlledSalesAccount,isSalesTeamManager};const update=new Function(...Object.keys(deps),code('updateSalesOrderGroup')+';return updateSalesOrderGroup;')(...Object.values(deps));await assert.rejects(update('SO1',{lines:[{id:'L1',quantity:20,rate:10}],allowProbationarySale:true},user),/exceeds available stock/);assert.deepEqual(mutations,[]);
});
