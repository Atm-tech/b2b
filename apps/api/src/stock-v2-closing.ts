import {createHash} from 'node:crypto';
import * as XLSX from 'xlsx';
import {stockRateReference} from '@aapoorti-b2b/domain';
export type ClosingItem={barcode:string;name:string;mrp:number;purchaseRate:number;sellingRate:number;quantity:number;sheet:string;row:number};
export function parseStockClosing(bytes:Buffer,sourceFile:string){
 const book=XLSX.read(bytes,{type:'buffer',cellFormula:true,cellNF:true});const items:ClosingItem[]=[],seen=new Set<string>();
 const required=['ARTICLE NAME','BARCODE','MRP','PUR RATE','CLOS QTY'];
 for(const sheetName of book.SheetNames){const sheet=book.Sheets[sheetName];const rows=XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,defval:null,blankrows:true});if(!rows.some(r=>r.some(v=>v!==null&&v!=='')))continue;
  const header=rows[0].map(v=>String(v??'').trim().toUpperCase());if(!required.every(h=>header.filter(v=>v===h).length===1))throw Error(`${sheetName}: expected ${required.join(', ')}.`);
  for(let i=1;i<rows.length;i++){if(rows[i].every(v=>v===null||v===''))continue;const where=`${sheetName}!${i+1}`;
   const cell=(key:string)=>{const address=XLSX.utils.encode_cell({r:i,c:header.indexOf(key)});const c=sheet[address];if(c?.f)throw Error(`${where}: ${key} must be a source value, not a formula.`);return c;};
   const number=(key:string,positive=false)=>{const v=cell(key)?.v;if(typeof v!=='number'||!Number.isFinite(v)||(positive?v<=0:v<0))throw Error(`${where}: invalid ${key}.`);return v;};
   const bc=cell('BARCODE');if(typeof bc?.v==='number'&&(!Number.isSafeInteger(bc.v)||bc.v<0))throw Error(`${where}: barcode precision is unsafe.`);
   const barcode=typeof bc?.v==='number'&&/^0+$/.test(bc.z||'')?XLSX.utils.format_cell(bc).trim():String(bc?.v??'').trim();if(!/^[A-Za-z0-9][A-Za-z0-9_/-]{0,63}$/.test(barcode))throw Error(`${where}: invalid barcode.`);
   const name=String(cell('ARTICLE NAME')?.v??'').trim();if(!name)throw Error(`${where}: article name missing.`);
   const mrp=number('MRP',true);if(Math.abs(mrp*100-Math.round(mrp*100))>1e-6)throw Error(`${where}: MRP must have at most two decimals.`);
   const key=JSON.stringify([barcode,mrp]);if(seen.has(key))throw Error(`${where}: duplicate Barcode + MRP. Resolve the source rows before posting.`);seen.add(key);
   const purchaseRate=number('PUR RATE');items.push({barcode,name,mrp,purchaseRate,sellingRate:stockRateReference(purchaseRate),quantity:number('CLOS QTY'),sheet:sheetName,row:i+1});
  }
 }
 if(!items.length||items.length>5000)throw Error('Closing file must contain 1–5,000 article/MRP variants.');
 const mrps=new Map<string,Set<number>>();for(const i of items){if(!mrps.has(i.barcode))mrps.set(i.barcode,new Set());mrps.get(i.barcode)!.add(i.mrp);}
 return {sourceFile,sha256:createHash('sha256').update(bytes).digest('hex'),items,summary:{variants:items.length,barcodes:mrps.size,multipleMrpBarcodes:[...mrps.values()].filter(v=>v.size>1).length,positiveStock:items.filter(i=>i.quantity>0).length,zeroStock:items.filter(i=>i.quantity===0).length,totalQuantity:items.reduce((n,i)=>n+i.quantity,0),purchaseValue:items.reduce((n,i)=>n+i.quantity*i.purchaseRate,0),referenceAboveMrp:items.filter(i=>i.sellingRate>i.mrp).map(i=>({barcode:i.barcode,mrp:i.mrp,referenceRate:i.sellingRate,quantity:i.quantity}))}};
}
