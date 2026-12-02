(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.OfflineDomain=factory()})(globalThis,function(){
 const money=n=>Math.round(n*100)/100;
 function canonical(value){if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';return JSON.stringify(value)}
 function quote(products,promotions,items,stock,point){
  if(!Array.isArray(items)||!items.length||items.length>300)throw Error('Add 1 to 300 items');const byId=new Map(products.map(p=>[p.id,p])),merged=new Map();
  for(const item of items){if(!Number.isSafeInteger(item.qty)||item.qty<1||item.qty>100000||!byId.has(item.id))throw Error('Invalid product or quantity');merged.set(item.id,(merged.get(item.id)||0)+item.qty)}
  const lines=[...merged].map(([id,qty])=>{const p=byId.get(id);if((stock[point+'|'+id]||0)<qty)throw Error('Device stock allocation exhausted: '+p.name);if(!Number.isFinite(p.price)||p.price<0)throw Error('Invalid price');let unit=p.price;const offers=promotions.filter(o=>o.active&&(!o.product||o.product===id));for(const o of offers){if(!Number.isFinite(o.percent)||o.percent<=0||o.percent>100)throw Error('Invalid promotion');unit*=1-o.percent/100}unit=money(unit);return {id,name:p.name,barcode:p.barcode,qty,price:p.price,unitPrice:unit,total:money(unit*qty),promotions:offers.map(o=>o.name)}});
  return {lines,total:money(lines.reduce((n,l)=>n+Math.round(l.total*100),0)/100)};
 }
 function payments(rows,total,methods){if(!Array.isArray(rows)||!rows.length||rows.some(p=>!methods.includes(p.method)||!Number.isFinite(p.amount)||p.amount<=0||Math.abs(money(p.amount)-p.amount)>.000001)||Math.abs(rows.reduce((n,p)=>n+Math.round(p.amount*100),0)-Math.round(total*100))!==0)throw Error('Payments must equal the bill total');return rows.map(p=>({method:p.method,amount:money(p.amount)}))}
 const methods=['CASH','UPI','ICICI CARD','REDEMPTION TOKEN','SODEXO CARD','CHEQUE','PINE','SODEXO UPI'];
 return {canonical,quote,payments,money,methods,version:1};
});
