import type { GenesisProduct } from "@aapoorti-b2b/domain";
const normalize = (value: string) => value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim().replace(/\s+/g, " ");
export function searchGenesisProducts(products: GenesisProduct[], query: string, limit = 10): GenesisProduct[] {
  const term = normalize(query);
  if (!term) return [];
  const compact = term.replace(/ /g, ""), tokens = term.split(" ");
  return products.map(product => {
    const barcode = product.barcode.toLowerCase(), name = normalize(product.article);
    let score = 0;
    if (barcode === query.trim().toLowerCase()) score = 2000;
    else if (barcode.startsWith(term)) score = 1500;
    else if (name === term) score = 1300;
    else if (barcode.includes(term)) score = 900;
    else if (name.startsWith(term)) score = 800;
    else if (name.includes(term)) score = 600;
    else if (name.replace(/ /g, "").includes(compact)) score = 550;
    else if (tokens.every(token => name.includes(token) || barcode.includes(token))) score = 400;
    return { product, score };
  }).filter(result => result.score > 0).sort((a,b) => Number(b.score===2000)-Number(a.score===2000) || a.product.article.localeCompare(b.product.article,"en",{sensitivity:"base",numeric:true}) || a.product.barcode.localeCompare(b.product.barcode)).slice(0,limit).map(result => result.product);
}
