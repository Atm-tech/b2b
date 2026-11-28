import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { inflateRawSync } from "node:zlib";
import { genesisExportFile, genesisExportRows, genesisZip } from "../src/genesis-export.js";
import type { GenesisDco } from "@aapoorti-b2b/domain";
const dco=(number:string,quantity:number,rsp=9.5):GenesisDco=>({id:number,number,source:"GP",destination:"Kolar",createdAt:"2026-11-28T01:00:00Z",createdBy:"Mr. Pathak",createdById:1,createdByUsername:"pathak",datasetId:"dataset",remarks:"",totalQuantity:quantity,totalAmount:quantity*rsp,lines:[{barcode:"001234",article:"Water",mrp:10,rsp,closingQuantity:100,hsn:null,uom:null,sourceSheet:"Stock",sourceRow:2,quantity,amount:quantity*rsp}]});
test("Ginesys exports preserve DCO boundaries, text barcodes and integer quantities",()=>{
 const dcos=[dco("DCO/GB1",2),dco("DCO/GB2",3)];
 assert.equal(genesisExportFile(dcos,"ginesys","txt",false).toString(),"DCO/GB1\t001234\t2\tKolar\r\nDCO/GB2\t001234\t3\tKolar\r\n");
 const book=XLSX.read(genesisExportFile(dcos,"ginesys","xlsx",false),{type:"buffer",cellNF:true});
 assert.deepEqual(XLSX.utils.sheet_to_json(book.Sheets.DCOs,{header:1}),[["DCO/GB1","001234",2,"Kolar"],["DCO/GB2","001234",3,"Kolar"]]);
 assert.equal(book.Sheets.DCOs.B1.t,"s");assert.equal(book.Sheets.DCOs.C1.z,"0");
 assert.throws(()=>genesisExportRows([dco("legacy",1.5)],"ginesys",false),/will not be rounded/);
});
test("cumulative exports combine quantities and actual amounts, while detailed amounts keep decimals",()=>{
 const dcos=[dco("DCO/GB1",2,9.5),dco("DCO/GB2",3,10.25)];
 assert.deepEqual(genesisExportRows(dcos,"summary",true),[["Barcode","Article","Quantity","Amount","Market"],["001234","Water",5,49.75,"Kolar"]]);
 const text=genesisExportFile(dcos,"detailed","txt",false).toString();assert.ok(text.includes("\t2\t10.00\t9.50\t19.00\r\n"));
});
test("per-DCO ZIP entries contain separately recoverable import files",()=>{
 const zip=genesisZip([{name:"first.txt",bytes:Buffer.from("DCO1\t001234\t2\r\n")},{name:"second.txt",bytes:Buffer.from("DCO2\tA108298\t3\r\n")}]);
 let offset=0;const restored=[];
 while(zip.readUInt32LE(offset)===0x04034b50){const size=zip.readUInt32LE(offset+18),nameLength=zip.readUInt16LE(offset+26),extra=zip.readUInt16LE(offset+28);const start=offset+30+nameLength+extra;restored.push([zip.subarray(offset+30,offset+30+nameLength).toString(),inflateRawSync(zip.subarray(start,start+size)).toString()]);offset=start+size;}
 assert.deepEqual(restored,[["first.txt","DCO1\t001234\t2\r\n"],["second.txt","DCO2\tA108298\t3\r\n"]]);
 assert.equal(zip.readUInt32LE(offset),0x02014b50);assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50);assert.equal(zip.readUInt16LE(zip.length-12),2);
});

test("all profiles include market and cumulative rows stay separate between markets",()=>{
 const first=dco("DCO/1",2),second={...dco("DCO/2",3),destination:"Indrapuri"};
 for(const profile of ["ginesys","barcode","detailed","summary"] as const){
  const rows=genesisExportRows([first,second],profile,true);const market=rows[0].indexOf("Market");assert.ok(market>=0);assert.deepEqual(new Set(rows.slice(1).map(row=>row[market])),new Set(["Kolar","Indrapuri"]));
  for(const format of ["txt","xlsx"] as const){const bytes=genesisExportFile([first,second],profile,format,true);if(format==="txt"){assert.match(bytes.toString(),/Kolar/);assert.match(bytes.toString(),/Indrapuri/);}else{const book=XLSX.read(bytes,{type:"buffer"});assert.deepEqual(XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1}),rows);}}
 }
 assert.equal(genesisExportRows([first,second],"summary",false).length,2);
});
