/** Advisory pricing only. Sales validation deliberately does not enforce this reference. */
export function stockRateReference(purchaseRate:number){
 if(!Number.isFinite(purchaseRate)||purchaseRate<0)throw Error('Invalid purchase rate.');
 return Math.max(0,Math.ceil((purchaseRate*1.03-1e-9)*100)/100);
}
export function stockRateSpread(purchaseRate:number,sellingRate:number){
 if(!Number.isFinite(purchaseRate)||purchaseRate<0||!Number.isFinite(sellingRate)||sellingRate<0)throw Error('Invalid rate.');
 const spread=sellingRate-purchaseRate;
 return {amount:Math.round((spread+Number.EPSILON)*100)/100,percent:purchaseRate>0?spread/purchaseRate*100:null};
}
