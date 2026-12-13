import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {writeFile,unlink} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {JSDOM} from "jsdom";
import * as XLSX from "xlsx";

test("product reports retain individual MRPs, quantities and order settlement totals", async () => {
  const output = new URL(`.product-rows-${process.pid}.mjs`,import.meta.url);
  const bundle = await build({
    stdin:{contents:"export * from './app/productRows'; export * from './app/shared';",resolveDir:fileURLToPath(new URL("../src/",import.meta.url)),loader:"tsx"},
    bundle:true,platform:"node",format:"esm",jsx:"automatic",packages:"external",define:{"import.meta.env":"{}"},
    loader:{".svg":"dataurl",".css":"empty"},write:false
  });
  await writeFile(output,bundle.outputFiles[0].contents);
  const dom=new JSDOM("",{url:"http://localhost/"});
  globalThis.window=dom.window;
  try {
    const m=await import(output.href);
    const products=[140,150].map(mrp=>({sku:"BC-8906069960618-MRP-"+mrp*100,name:"Sanchi Ghee 200g",mrp}));
    const lines=products.map((p,i)=>({id:String(i),productSku:p.sku,quantityOrdered:i+1,rate:100,taxableAmount:100*(i+1),gstAmount:5*(i+1),totalAmount:105*(i+1)}));
    const order={id:"PO-1",party:"Sample",lines,paid:200,pending:115,settlement:"Partial",status:"Received",warehouse:"W",delivery:"Complete"};
    const rows=m.reportRows(products,order,"11 Dec");
    const headers=["PO / Cart","Supplier","Date","Product","MRP","Qty","Rate","Taxable","GST","Total","Order Paid","Order Pending","Settlement","Workflow","Warehouse","Delivery"];
    const workbook=await m.buildStatusWorkbook(headers,rows);
    const sheet=XLSX.read(XLSX.write(workbook,{type:"buffer",bookType:"xlsx"})).Sheets.Received;
    const saved=XLSX.utils.sheet_to_json(sheet,{header:1}).slice(1);
    assert.deepEqual(saved.map(row=>row.slice(3,6)),[["Sanchi Ghee 200g",140,1],["Sanchi Ghee 200g",150,2]]);
    assert.deepEqual([9,10,11].map(i=>saved.reduce((s,r)=>s+Number(r[i]),0)),[315,200,115]);
    assert.equal(sheet["!autofilter"].ref,"A1:P3");
    assert.deepEqual(m.routeProducts("Tea, leaf x 2, Ghee x 4"),[{sku:"Tea, leaf",quantity:2},{sku:"Ghee",quantity:4}]);
    assert.deepEqual(m.productCells([],"BC-8906069960618-MRP-15000-OPEN"),["Product name unavailable",150]);
    const task={createdAt:"2026-12-11",linkedOrderIds:["PO-1"],routeStops:[{orderId:"PO-1",productSummary:products.map(p=>p.sku+" x 1").join(", ")}]};
    const stops=m.deliveryTaskExportRows([task],products);
    assert.equal(stops.length,2);
    assert.ok(stops.every(row=>row.length===m.deliveryTaskExportHeaders().length && !JSON.stringify(row).includes("BC-")));
  } finally {
    dom.window.close();
    delete globalThis.window;
    await unlink(output);
  }
});
