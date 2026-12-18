import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {JSDOM} from 'jsdom'
import {act,createElement,useState} from 'react'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {unlink} from 'node:fs/promises'
test('product master adds, validates, submits and removes barcode fields and finds aliases',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'})
 for(const k of ['window','document','HTMLElement','HTMLInputElement','Event','localStorage'])globalThis[k]=dom.window[k]
 globalThis.requestAnimationFrame=()=>0
 globalThis.IS_REACT_ACT_ENVIRONMENT=true
 const file=fileURLToPath(new URL('.barcode-'+process.pid+'.mjs',import.meta.url))
 let root
 try{
 await build({stdin:{contents:"export {ProductAdminView} from './features/admin/AdminAndSupportViews';export {catalogSearchScore} from './features/catalog/catalogUtils';export {stockFirstCatalog} from './features/stock-v2/stockCatalog'",resolveDir:fileURLToPath(new URL('../src/',import.meta.url)),loader:'tsx'},outfile:file,bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',define:{'import.meta.env':'{}'},loader:{'.css':'empty','.svg':'dataurl'}})
 const m=await import(pathToFileURL(file).href)
 let saved
 function Form(){
 const [productForm,setProductForm]=useState({sku:'sku1',name:'Item',unit:'PCS',category:'Food',subCategory:'',offerPrice:'',allowedWarehouseIds:[],mrp:'30',rsp:'20'})
 return createElement(m.ProductAdminView,{snapshot:{products:[],warehouses:[]},bulkCsv:'',productForm,setProductForm,onCreate:b=>{saved=b}})
 }
 root=(await import('react-dom/client')).createRoot(document.getElementById('root'))
 await act(async()=>root.render(createElement(Form)))
 const click=async text=>act(async()=>[...document.querySelectorAll('button')].find(x=>x.textContent===text).click())
 const fields=()=>document.querySelectorAll('[placeholder="Scan or type barcode"]')
 async function enter(i,value){await act(async()=>{const input=fields()[i];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}))})}
 await enter(0,'00123')
 await click('+ Add barcode')
 await enter(1,'00123')
 assert.equal(fields()[1].validity.valid,false)
 await enter(1,'00456')
 await click('Create product')
 assert.equal(saved.barcode,'00123')
 assert.deepEqual(saved.additionalBarcodes,['00456'])
 assert.equal(m.catalogSearchScore(saved,'00456'),950)
 assert.equal(m.stockFirstCatalog([saved],[],'00456').length,1)
 await click('Remove')
 assert.equal(fields().length,1)
 }finally{if(root)await act(async()=>root.unmount());await unlink(file).catch(()=>{});dom.window.close()}
})
