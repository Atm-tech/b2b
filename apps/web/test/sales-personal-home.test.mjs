import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';import {createElement} from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const url=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
let code=ts.transpileModule(readFileSync(new URL('../src/features/sales/SalesTeamDashboard.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
for(const name of ['react','react/jsx-runtime','@aapoorti-b2b/domain'])code=code.replaceAll(`from "${name}"`,`from "${import.meta.resolve(name)}"`);
for(const [name,source]of Object.entries({'./SalesAnalyticsCharts':'export const SalesAnalyticsCharts=()=>"TEAM CHARTS";','../../components/ui':'export const Panel=({title,children})=>[title,children]; export const DataTable=({headers,rows})=>JSON.stringify({headers,rows}); export const MetricCard=({label})=>label;','../../app/shared':'export const formatMoney=String; export const formatDateTimeIst=String;'}))code=code.replaceAll(`from "${name}"`,`from "${url(source)}"`);
const {SalesTeamDashboard}=await import(url(code));
test('personal home shows only own list even if snapshot contains another salesperson',()=>{
const snapshot={users:[{id:1,username:'s1',role:'Sales'}],products:[],warehouses:[],salesOrders:[{id:'OWN-ORDER',salesmanId:1,shopName:'Own customer',quantity:1,totalAmount:10},{id:'OTHER-ORDER',salesmanId:2,shopName:'Other customer',quantity:2,totalAmount:20}]};
const output=renderToStaticMarkup(createElement(SalesTeamDashboard,{snapshot,user:{id:1,username:'s1',role:'Sales'},onDateRange:()=>{}}));assert.ok(output.includes('OWN-ORDER'));for(const hidden of ['OTHER-ORDER','Other customer','Booked value','Open orders','TEAM CHARTS','Load date range'])assert.ok(!output.includes(hidden));assert.ok(output.includes('My orders'));
});
