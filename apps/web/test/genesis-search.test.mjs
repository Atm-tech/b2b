import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const source = readFileSync(new URL("../src/features/genesis/genesisSearch.ts",import.meta.url),"utf8");
const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {searchGenesisProducts} = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const items = [
  {barcode:"0012345",article:"TATA SALT 500GM"},
  {barcode:"001234",article:"TATA SALT 1KG"},
  {barcode:"A108298",article:"SIVEYA 400GM"},
  {barcode:"890999",article:"TEA TATA GOLD 250GM"},
];
test("predictive search matches names, multiple words and compact pack sizes",()=>{
 assert.equal(searchGenesisProducts(items,"salt tata").length,2);
 assert.equal(searchGenesisProducts(items,"tatasalt1kg")[0].barcode,"001234");
 assert.equal(searchGenesisProducts(items,"  siveya ")[0].barcode,"A108298");
 assert.deepEqual(searchGenesisProducts(items,"unknown"),[]);
 assert.deepEqual(searchGenesisProducts(items,"   "),[]);
});
test("exact scans outrank barcode prefixes and retain leading zeros and alphanumeric IDs",()=>{
 assert.equal(searchGenesisProducts(items,"001234")[0].article,"TATA SALT 1KG");
 assert.equal(searchGenesisProducts(items,"A108298")[0].barcode,"A108298");
 assert.equal(searchGenesisProducts(items,"tata",1).length,1);
});
