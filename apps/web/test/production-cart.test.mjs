import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

test('production carts restore independently, expire after an hour without edits, and stay cleared',async()=>{
 const bundle=await build({entryPoints:[fileURLToPath(new URL('../src/features/stock-v2/cartStore.ts',import.meta.url))],bundle:true,format:'esm',write:false});
 const {saveCart,cartKey,savedCart,restoreCarts,openCart}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
 const dom=new JSDOM('',{url:'http://localhost/'});
 const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:dom.window.localStorage});
 try{
  const first=100000, hour=3600000;
  const cart={module:'Sales',values:{orderForm:JSON.stringify({shopId:'C',warehouseId:'W'}),cartId:'approval-cart',catalogDraft:JSON.stringify({cartLines:[{productSku:'V',quantity:'33',rate:'80'}],collectorUsername:'ravi'})}};
  saveCart(7,'W',cart,first);
  saveCart(7,'W',{...cart,module:'Purchases'},first+1);
  assert.deepEqual(restoreCarts(8,'W',{},first),{});
  assert.deepEqual(restoreCarts(7,'other',{},first),{});
  const restored=restoreCarts(7,'W',{},first+hour-1);
  assert.deepEqual(restored.Sales.values,cart.values);
  saveCart(7,'W',openCart(restored.Sales),first+hour-1);
  assert.equal(savedCart(cartKey(7,'W','Sales')).expiresAt,first+hour);
  const expired=restoreCarts(7,'W',restored,first+hour);
  assert.equal(expired.Sales,undefined);
  assert.ok(expired.Purchases);
  const edited=openCart(restored.Purchases);
  edited.values.catalogDraft=JSON.stringify({cartLines:[{productSku:'V',quantity:'44',rate:'80'}]});
  saveCart(7,'W',edited,first+hour);
  assert.equal(savedCart(cartKey(7,'W','Purchases')).expiresAt,first+2*hour);
  saveCart(7,'W',{...edited,values:{catalogDraft:'{"cartLines":[]}'}},first+hour+1);
  assert.deepEqual(restoreCarts(7,'W',restored,first+hour+2),{});
 }finally{
  if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;
  dom.window.close();
 }
});
