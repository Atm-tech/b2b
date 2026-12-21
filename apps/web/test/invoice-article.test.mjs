import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {writeFile,unlink,mkdir} from 'node:fs/promises';import {fileURLToPath,pathToFileURL} from 'node:url';import {JSDOM} from 'jsdom';
test('bill PDFs and print views lead with article names and retain barcode/MRP as secondary details',async()=>{
 const output=fileURLToPath(new URL(`.invoice-article-${process.pid}.mjs`,import.meta.url));const bundle=await build({stdin:{contents:"export {api,TOKEN_KEY,printSalesInvoice,printPurchaseInvoice,buildSalesInvoicePdf,buildPurchaseInvoicePdf,salesInvoiceHtml,purchaseInvoiceHtml,invoiceArticle} from './apps/web/src/app/shared';export {emptyGenesisB2bSnapshot,calculateTaxAmounts} from '@aapoorti-b2b/domain';",resolveDir:fileURLToPath(new URL('../../../',import.meta.url)),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl'},write:false,plugins:[{name:'css',setup(b){b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));}}]});await writeFile(output,bundle.outputFiles[0].contents);const dom=new JSDOM('',{url:'https://b2b-api-theta.vercel.app/'}),previous=Object.getOwnPropertyDescriptor(globalThis,'window');Object.defineProperty(globalThis,'window',{configurable:true,value:dom.window});
 try{const m=await import(pathToFileURL(output).href),s=m.emptyGenesisB2bSnapshot();s.warehouses=[{id:'W',name:'Wholesale Warehouse'}];s.counterparties=[{id:'P',name:'Sample customer',type:'Shop',gstNumber:'N/A',contactPerson:'Customer',mobileNumber:'',address:'',city:''}];
 const articles=[['BC-8901314695543-MRP-7300','COLGATE MAXFRESH RED 81G','8901314695543',73,12,60,0.081],['BC-8909106089969-MRP-1000','VIM BAR 110+20G','8909106089969',10,300,8.75,0.13],['BC-8901719138201-MRP-500','PARLE KRACK JACK 25.2G','8901719138201',5,288,4.41,0.0252],['BC-8901719135088-MRP-500','PARLE MONACO BISCUITS 26.1G','8901719135088',5,288,4.41,0.0261],['BC-8901314695543-MRP-8000','COLGATE MAXFRESH RED 81G','8901314695543',80,6,65,0.081],['LEGACY ARTICLE','LEGACY ARTICLE','',10,4,8,0.05],['LONG-PACK','A LONG ARTICLE NAME WITH EXTRA PACK DETAILS TO VERIFY WRAPPING AND SECONDARY BARCODE INFORMATION 100GM','0012345678901',100,2,80,0.1],['SOAP','SOAP <& CLEAN','0012345678902',20,6,16,0.1]];
 s.products=articles.map(([sku,name,barcode,mrp,,,weight])=>({sku,name,barcode,mrp,defaultWeightKg:weight,unit:'PCS',slabs:[],allowedWarehouseIds:['W']}));
 s.salesOrders=articles.map(([sku,,,_mrp,quantity,rate],i)=>({id:'L'+i,cartId:'SO-ARTICLE',shopId:'P',shopName:'Sample customer',salesmanName:'Sachin',salesmanId:1,productSku:sku,warehouseId:'W',quantity,rate,cdTodRate:rate,cdAmount:0,todAmount:0,...m.calculateTaxAmounts(quantity,rate,5,'Inclusive'),status:'Booked',paymentMode:'Cash',cashTiming:'Later',billingType:'B2C',deliveryMode:'Self Collection',deliveryCharge:0,note:'',createdAt:'2026-12-08T08:00:00Z'}));
 const group={id:'SO-ARTICLE',lines:s.salesOrders.slice(0,1)},html=m.salesInvoiceHtml(s,group);assert.match(html,/<strong>COLGATE MAXFRESH RED 81G<\/strong>/);assert.match(html,/<small>Barcode: 8901314695543 \| MRP 73.00<\/small>/);assert.match(html,/SOAP &lt;&amp; CLEAN/);assert.ok(!html.includes('<td>BC-'));assert.match(html,/MRP 80.00/);const footer=new JSDOM(html).window.document.querySelector('tfoot');assert.ok(footer);assert.match(footer.textContent,/906/);assert.match(footer.textContent,/6,563.16/);
 const pdf=Buffer.from(await(await m.buildSalesInvoicePdf(s,group)).arrayBuffer()),text=pdf.toString('latin1');for(const name of ['COLGATE MAXFRESH RED 81G','VIM BAR 110+20G','PARLE KRACK JACK 25.2G','PARLE MONACO BISCUITS 26.1G'])assert.ok(text.includes(name),name);assert.ok(!text.includes('BC-8901314695543-MRP-7300'));assert.ok(text.includes('MRP 73.00'));assert.ok(text.includes('MRP 80.00'));assert.ok(text.includes('Total quantity: 906 | Total weight: 56.232 kg'));assert.ok(text.includes('GRAND TOTAL'));const fiveSnapshot={...s,salesOrders:s.salesOrders.slice(0,5)},five=Buffer.from(await(await m.buildSalesInvoicePdf(fiveSnapshot,{id:'SO-ARTICLE',lines:fiveSnapshot.salesOrders})).arrayBuffer());assert.equal((five.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,1,'five-line SO includes totals on the same page');
 s.purchaseOrders=s.salesOrders.map(l=>({...l,id:'P'+l.id,cartId:'PO-ARTICLE',quantityOrdered:l.quantity,quantityReceived:0,supplierId:'P',supplierName:'Sample supplier',purchaserName:'Buyer',purchaserId:2,status:'Order Placed - Pending Delivery'}));const pg={id:'PO-ARTICLE',lines:s.purchaseOrders.slice(0,1)};assert.match(m.purchaseInvoiceHtml(s,pg),/<strong>VIM BAR 110\+20G<\/strong>/);const purchase=Buffer.from(await(await m.buildPurchaseInvoicePdf(s,pg)).arrayBuffer());assert.ok(!purchase.toString('latin1').includes('BC-8909106089969-MRP-1000'));assert.ok(purchase.toString('latin1').includes('Total quantity: 906 | Total weight: 56.232 kg'));assert.match(m.purchaseInvoiceHtml(s,pg),/<tfoot/);assert.equal(m.invoiceArticle(s,'OLD ARTICLE NAME').name,'OLD ARTICLE NAME');assert.equal(m.invoiceArticle(s,'BC-9999999999999-MRP-1000').name,'Article details unavailable');
 const original = JSON.stringify(s);
 dom.window.localStorage.setItem(m.TOKEN_KEY, 'test-session');
 for (const [type,order,buildPdf,print] of [
   ['Shop',group,m.buildSalesInvoicePdf,m.printSalesInvoice],
   ['Supplier',pg,m.buildPurchaseInvoicePdf,m.printPurchaseInvoice]
 ]) {
   let calls=0, printed='';
   dom.window.open=()=>({document:{write:html=>{printed=html},close(){}},focus(){},print(){}});
   m.api.get=async(url,config)=>{
     assert.equal(url,'/counterparties/P/invoice');
     assert.equal(config.headers.authorization,'Bearer test-session');
     return {data:{id:'P',type,name:'Current '+type+' '+(++calls),gstNumber:'UPDATEDGST',
       contactPerson:'Updated contact',mobileNumber:'1234567890',address:'Main Road',city:'Bhopal',deliveryAddress:'Depot'}};
   };
   const content=Buffer.from(await(await buildPdf(s,order)).arrayBuffer()).toString('latin1');
   assert.ok(content.includes('Current '+type+' 1'));
   await print(s,order);
   assert.ok(printed.includes('Current '+type+' 2'));
   for(const output of [content,printed]){
     for(const value of ['UPDATEDGST','Updated contact','1234567890','Main Road','Depot','Bhopal'])assert.ok(output.includes(value),value);
     assert.doesNotMatch(output,/Sample customer|Sample supplier/);
   }
   m.api.get=async()=>{throw Error('Party unavailable')};
   await assert.rejects(buildPdf(s,order),/Party unavailable/);
   assert.equal(JSON.stringify(s),original);
 }
 if(process.env.INVOICE_PREVIEW_DIR){await mkdir(process.env.INVOICE_PREVIEW_DIR,{recursive:true});await writeFile(process.env.INVOICE_PREVIEW_DIR+'/article-sales.pdf',pdf);await writeFile(process.env.INVOICE_PREVIEW_DIR+'/five-line-sales.pdf',five);await writeFile(process.env.INVOICE_PREVIEW_DIR+'/article-purchase.pdf',purchase);}
 }finally{if(previous)Object.defineProperty(globalThis,'window',previous);else delete globalThis.window;dom.window.close();await unlink(output);}
});
