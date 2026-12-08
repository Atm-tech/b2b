import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {test} from 'node:test';import ts from 'typescript';
const source=ts.createSourceFile('CatalogOrderView.tsx',readFileSync(new URL('../src/features/catalog/CatalogOrderView.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);const functions=[];function visit(node){if(ts.isFunctionDeclaration(node)&&['sortProducts','resolveCatalogProduct'].includes(node.name?.text||''))functions.push(node.getText(source));ts.forEachChild(node,visit);}visit(source);const code=ts.transpileModule(functions.join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
const zero={sku:'A',name:'A zero',price:1},available={sku:'Z',name:'Z available',price:100};
function setup(isPurchase=false,catalogSort='relevance',warehouseId='W1',overrides={}){const deps={isPurchase,catalogSort,orderForm:{warehouseId},getWarehouseStock:sku=>sku==='Z'?3:0,getAvailableStock:()=>9,productSalePrice:p=>p.price,productMargin:p=>p.price,search:'',productMatchScore:()=>0,catalogVariantSelection:{},cartLines:[],...overrides};return new Function(...Object.keys(deps),code+';return {sortProducts,resolveCatalogProduct};')(...Object.values(deps));}
test('sales catalogue keeps zero stock last in the selected warehouse, including price sorts and grouped variants',()=>{for(const sort of ['relevance','brand','price-asc','price-desc']){const controls=setup(false,sort);assert.deepEqual([zero,available].sort(controls.sortProducts).map(p=>p.sku),['Z','A']);assert.equal(controls.resolveCatalogProduct({familyKey:'F',variants:[zero,available]}).sku,'Z');}assert.equal(setup(true).sortProducts(zero,available)<0,true,'Purchase catalogue remains alphabetical');assert.equal(setup(false,'relevance','').sortProducts(zero,available)<0,true,'Stock in other permitted warehouses counts when none is selected');});

test('search prioritizes relevance, then the largest available stock, with unavailable products last',()=>{
 const rows=[{sku:'LOW',name:'A low stock',score:900,stock:2},{sku:'HIGH',name:'Z high stock',score:900,stock:100},{sku:'EXACT',name:'Exact match',score:1000,stock:1},{sku:'LOOSE',name:'Loose match',score:180,stock:10000},{sku:'EMPTY',name:'Empty exact match',score:1000,stock:0}];
 const stocks=new Map(rows.map(p=>[p.sku,p.stock]));
 for(const warehouse of ['W1',''])for(const sort of ['relevance','brand','price-asc']){
  const controls=setup(false,sort,warehouse,{search:'article',productMatchScore:p=>p.score,getWarehouseStock:sku=>stocks.get(sku),getAvailableStock:sku=>stocks.get(sku)});
  assert.deepEqual([...rows].sort(controls.sortProducts).map(p=>p.sku),['EXACT','HIGH','LOW','LOOSE','EMPTY']);
 }
});
