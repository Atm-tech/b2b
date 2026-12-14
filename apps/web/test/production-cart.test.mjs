import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

test('production carts restore independently, expire after an hour without edits, and stay cleared',async()=>{
 const bundle=await build({entryPoints:[fileURLToPath(new URL('../src/features/stock-v2/cartStore.ts',import.meta.url))],bundle:true,format:'esm',write:false});
 const {saveCart,cartKey,savedCart,restoreCarts,openCart,holdCart,heldCarts,resumeHeld}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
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

  const key=cartKey(7,'W','Sales');
  saveCart(7,'W',cart,first);
  holdCart(key,'First customer',first+100);
  assert.equal(savedCart(key),null);
  assert.deepEqual(heldCarts(8,'W',first+101),[]);
  assert.deepEqual(heldCarts(7,'other',first+101),[]);
  const [held]=heldCarts(7,'W',first+101);
  assert.equal(held.party,'First customer');
  assert.equal(held.expiresAt,first+hour);
  const second={...cart,values:{...cart.values,cartId:'second-cart',orderForm:JSON.stringify({shopId:'D',warehouseId:'W'})}};
  saveCart(7,'W',second,first+200);
  assert.throws(()=>resumeHeld(8,'W',held,first+250));
  const swapped=resumeHeld(7,'W',held,first+300);
  assert.equal(swapped.values.cartId,'approval-cart');
  assert.equal(savedCart(key).expiresAt,first+hour);
  assert.equal(JSON.parse(swapped.values.catalogDraft).cartOpen,true);
  assert.throws(()=>resumeHeld(7,'W',held,first+310));
  const [other]=heldCarts(7,'W',first+320);
  assert.equal(other.expiresAt,first+200+hour);
  saveCart(7,'W',{...swapped,values:{}},first+321);
  assert.equal(resumeHeld(7,'W',other,first+400).values.cartId,'second-cart');
  holdCart(key,'Second customer',first+500);
  assert.deepEqual(heldCarts(7,'W',first+200+hour),[]);
  assert.throws(()=>resumeHeld(7,'W',heldCarts(7,'W',first+600)[0],first+200+hour));
 }finally{
  if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;
  dom.window.close();
 }
});
