import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {writeFile,readFile,unlink} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {JSDOM} from 'jsdom';
test('analyst visual reports exclude cancelled value, preserve workflow counts and show empty denominators honestly',async()=>{
 const output=fileURLToPath(new URL(`.ana-visual-${process.pid}.mjs`,import.meta.url));
 const result=await build({stdin:{contents:"export * from './apps/web/src/features/analytics/ModuleVisuals';export {emptyGenesisB2bSnapshot} from '@aapoorti-b2b/domain';",resolveDir:fileURLToPath(new URL('../../../',import.meta.url)),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',packages:'external',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl'},write:false,plugins:[{name:'css',setup(b){b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));}}]});
 await writeFile(output,result.outputFiles[0].contents);
 try{
  const m=await import(pathToFileURL(output).href),records=[{party:'Alpha Stores',createdAt:'2026-12-08T04:30:00Z',total:100,paid:40,pending:60,status:'Booked'},{party:'Beta Traders',createdAt:'2026-12-07T04:30:00Z',total:200,paid:200,pending:0,status:'Delivered'},{party:'Cancelled party',createdAt:'2026-12-06T04:30:00Z',total:9000,paid:0,pending:9000,status:'Cancelled'}];
  const html=renderToStaticMarkup(createElement(m.ReportVisuals,{records,side:'Sales'})),doc=new JSDOM(html).window.document;
  assert.deepEqual([...doc.querySelectorAll('.ana-kpi strong')].map(e=>e.textContent),['3','300.00','60.00']);
  assert.match(html,/80\.0%/);assert.match(html,/Cancelled/);assert.ok(!html.includes('NaN'));
  const empty=renderToStaticMarkup(createElement(m.ReportVisuals,{records:[],side:'Purchase'}));assert.match(empty,/No data/);assert.match(empty,/No records/);assert.ok(!empty.includes('NaN'));
  const snapshot=m.emptyGenesisB2bSnapshot();snapshot.stockSummary=[{warehouseName:'Wholesale',availableQuantity:100,reservedQuantity:10,blockedQuantity:5},{warehouseName:'Wholesale',availableQuantity:0,reservedQuantity:0,blockedQuantity:0},{warehouseName:'Wholesale',availableQuantity:-2,reservedQuantity:0,blockedQuantity:0}];
  const inventory=renderToStaticMarkup(createElement(m.InventoryVisuals,{snapshot}));assert.match(inventory,/33\.3%/);assert.match(inventory,/Negative stock/);assert.match(inventory,/98/);
  if(process.env.ANA_PREVIEW_DIR){const root=fileURLToPath(new URL('../../../',import.meta.url));const css=(await Promise.all(['styles.css','bconnect-workspace.css','app-shell.css','features/analytics/analytics.css','uat.css','features/analytics/ana-theme.css'].map(n=>readFile(root+'apps/web/src/'+n,'utf8')))).join('\n');for(const [name,content] of [['sales',html],['stock',inventory]])await writeFile(process.env.ANA_PREVIEW_DIR+'/'+name+'.html','<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><div class="ana-theme"><main class="app-shell"><header class="app-topbar"><div class="app-topbar-copy"><span class="small-label">B CONNECT / INTELLIGENCE</span><strong>'+name+'</strong></div><span>AAPOORTI</span><button class="ghost-button">Profile</button></header><section class="workspace-shell"><aside class="sidebar panel"><div class="sidebar-head"><span class="eyebrow">Role Menu</span><h2>Operations Analyst</h2></div><nav class="side-nav"><button class="tab-button">Home</button><button class="tab-button">Purchases</button><button class="tab-button active">'+name+'</button></nav></aside><div class="content-shell"><article class="panel"><div class="section-head"><h2>'+name+' intelligence</h2></div>'+content+'</article></div></section><nav class="mobile-tab-bar app-dock"><button class="tab-button">Home</button><button class="tab-button active">'+name+'</button><button class="tab-button">Stock</button></nav></main></div>');}
 }finally{await unlink(output);}
});
