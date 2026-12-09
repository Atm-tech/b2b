/** Search aliases never change a SKU, barcode, MRP or stock balance. */
export function catalogIdentityText(value:string){
 return value.toUpperCase().replace(/\bRIFILL\b/g,'REFILL').replace(/(\d+(?:\.\d+)?)\s*(?:GMS|GRAMS?|GM|G)\b/g,'$1GM').replace(/(\d+(?:\.\d+)?)\s*(?:KGS?|KILOGRAMS?)\b/g,'$1KG').replace(/[^A-Z0-9.]+/g,' ').replace(/\s+/g,' ').trim();
}
export function catalogArticleAlias(value:string){
 const text=catalogIdentityText(value);
 // Verified catalogue aliases: standard Red Label tea pouch/refill, keeping Natural Care distinct.
 return /^RED LABEL\b/.test(text)?text.replace(/\b(?:TEA|POUCH|REFILL)\b/g,'').replace(/\s+/g,' ').trim():text;
}
