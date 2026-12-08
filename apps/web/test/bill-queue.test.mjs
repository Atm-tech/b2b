import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const code=ts.transpileModule(readFileSync(new URL('../src/features/operations/billQueue.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {matchesBillQueue,compareBillQueue,billQueueDate}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const line=(id,date,party,amount,quantity)=>({id:id+'-L',cartId:id,createdAt:date,shopName:party,totalAmount:amount,quantity});
test('bill dates use IST midnight, inclusive boundaries and search the entire multi-article bill',()=>{
 const lines=[line('SO1','2026-12-07T19:00:00Z','Alpha shop',20,2),line('SO1','2026-12-07T19:00:00Z','Alpha shop',30,3)];assert.equal(billQueueDate(lines[0].createdAt),'2026-12-08');assert.ok(matchesBillQueue(lines,{search:'alpha SO1',from:'2026-12-08',to:'2026-12-08'}));assert.ok(!matchesBillQueue(lines,{search:'',from:'',to:'2026-12-07'}));assert.ok(matchesBillQueue(lines,{search:'',from:'',to:''}));assert.equal(lines.length,2);
});
test('sorts complete bills by chronology, party, aggregate amount and quantity',()=>{
 const a=[line('A','2026-12-07T08:00:00Z','Zeta',50,1),line('A','2026-12-07T08:00:00Z','Zeta',50,1)],b=[line('B','2026-12-08T08:00:00Z','Alpha',60,4)];assert.ok(compareBillQueue(a,b,'oldest')<0);assert.ok(compareBillQueue(a,b,'newest')>0);assert.ok(compareBillQueue(a,b,'party')>0);assert.ok(compareBillQueue(a,b,'amount')<0);assert.ok(compareBillQueue(a,b,'quantity')>0);
});
