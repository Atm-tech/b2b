import type { AppSnapshot, PurchaseOrder, SalesOrder } from "@aapoorti-b2b/domain";

type Products = AppSnapshot["products"];
type OrderLine = PurchaseOrder | SalesOrder;
const catalogues = new WeakMap<Products,Map<string,Products[number]>>();
const code = /^BC-.*-MRP-(\d+)(?:-.*)?$/i;

// Use the exact SKU. Two packs with the same name can have different MRPs.
export function productCells(products: Products, sku: string): [string, number | ""] {
  if (!sku) return ["",""];
  let index = catalogues.get(products);
  if (!index) {
    index = new Map(products.map(p => [p.sku,p]));
    catalogues.set(products,index);
  }
  const product = index.get(sku);
  const name = [product?.name, product?.articleName, product?.itemName, sku]
    .find(value => value?.trim() && !code.test(value.trim()) && !/^\d{8,14}$/.test(value.trim()));
  const price = Number(product?.mrp) || Number(code.exec(sku)?.[1])/100;
  return [name?.trim() || "Product name unavailable", Number.isFinite(price) && price>0 ? price : ""];
}

// Older delivery stops store "SKU x quantity, SKU x quantity". A comma
// inside a product name is not a separator.
export function routeProducts(summary = "") {
  return (summary || "").split(/(?<=\s[x×]\s[\d.]+)\s*,\s*|\r?\n/i).map(text=>{
    const match=text.trim().match(/^(.*)\s+[x×]\s+([\d.]+)$/i);
    return {sku:match ? match[1].trim() : text.trim(), quantity:match ? Number(match[2]) : ""};
  });
}

export function productLabel(products: Products, sku: string, recordedName?: string) {
  const [name,mrp] = productCells(products,sku);
  const label = recordedName && !code.test(recordedName) ? recordedName : name;
  return mrp ? `${label} · MRP ₹${mrp}` : label;
}

export function productQuantity(line: OrderLine) {
  return "quantityOrdered" in line ? line.quantityOrdered : line.quantity;
}

export function ProductRows({products,lines}: {products: Products; lines: OrderLine[]}) {
  return <div className="wide-field" style={{gridColumn:"1 / -1",overflowX:"auto"}}>
    <table style={{width:"100%",textAlign:"left"}}>
      <thead><tr><th>Product</th><th>MRP (₹)</th><th>Qty</th></tr></thead>
      <tbody>{lines.map(line=>{
        const [name,mrp]=productCells(products,line.productSku);
        return <tr key={line.id}><td style={{whiteSpace:"normal"}}>{name}</td><td>{mrp || "—"}</td><td>{productQuantity(line)}</td></tr>;
      })}</tbody>
    </table>
  </div>;
}

type ReportOrder = {
  id:string; party:string; lines:OrderLine[]; paid:number; pending:number;
  settlement:string; status:string; delivery:string;
} & ({warehouse:string} | {fulfillment:string});

export function reportRows(products:Products, order:ReportOrder, date:string) {
  return order.lines.map((line,i)=>[
    order.id,order.party,date,...productCells(products,line.productSku),productQuantity(line),line.rate,
    line.taxableAmount,line.gstAmount,line.totalAmount,
    i===0 ? order.paid : "",i===0 ? order.pending : "",order.settlement,order.status,
    ...("warehouse" in order ? [order.warehouse,order.delivery] : [order.delivery,order.fulfillment])
  ]);
}
