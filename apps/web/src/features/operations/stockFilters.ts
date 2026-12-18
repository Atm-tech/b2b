import type { AppSnapshot } from '@aapoorti-b2b/domain';
export type StockFilters={search:string;warehouse:string;brand:string;state:string;sort:string;combined:boolean;min:string;max:string;low:number};
export type StockRow={sku:string;name:string;brand:string;unit:string;warehouses:{id:string;name:string}[];available:number;reserved:number;blocked:number;barcode:string};
export function filterStock(snapshot:AppSnapshot,filters:StockFilters):StockRow[]{
 const products=new Map(snapshot.products.map(product=>[product.sku,product]));const result=new Map<string,StockRow>();
 const tokens=filters.search.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
 for(const stock of snapshot.stockSummary){
  if(filters.warehouse&&stock.warehouseId!==filters.warehouse)continue;
  const product=products.get(stock.productSku),brand=product?.brand?.trim()||'';
  if(filters.brand&&(filters.brand==='__unbranded__'?Boolean(brand):brand.toLocaleLowerCase()!==filters.brand))continue;
  const text=[stock.productSku,stock.productName,product?.name,brand,product?.barcode,...(product?.additionalBarcodes||[])].join(' ').toLocaleLowerCase();if(!tokens.every(token=>text.includes(token)))continue;
  const key=filters.combined?stock.productSku:JSON.stringify([stock.warehouseId,stock.productSku]);
  const row=result.get(key)||{sku:stock.productSku,name:product?.name||stock.productName,brand,unit:product?.unit||'Not set',warehouses:[],available:0,reserved:0,blocked:0,barcode:product?.barcode||''};
  if(!row.warehouses.some(item=>item.id===stock.warehouseId))row.warehouses.push({id:stock.warehouseId,name:stock.warehouseName});
  row.available+=stock.availableQuantity;row.reserved+=stock.reservedQuantity;row.blocked+=stock.blockedQuantity;result.set(key,row);
 }
 const compare=(a:string,b:string)=>a.localeCompare(b,'en',{sensitivity:'base',numeric:true});
 return [...result.values()].filter(row=>{
  if(filters.min!==''&&row.available<Number(filters.min))return false;if(filters.max!==''&&row.available>Number(filters.max))return false;
  return filters.state==='all'||filters.state==='available'&&row.available>0||filters.state==='zero'&&row.available<=0||filters.state==='low'&&row.available>0&&row.available<=filters.low||filters.state==='reserved'&&row.reserved>0||filters.state==='blocked'&&row.blocked>0;
 }).sort((a,b)=>{
  const alpha=compare(a.name,b.name)||compare(a.sku,b.sku)||compare(a.warehouses[0]?.name||'',b.warehouses[0]?.name||'');
  return filters.sort==='quantity-desc'?b.available-a.available||alpha:filters.sort==='quantity-asc'?a.available-b.available||alpha:filters.sort==='za'?-alpha:filters.sort==='brand'?compare(a.brand,b.brand)||alpha:filters.sort==='warehouse'?compare(a.warehouses[0]?.name||'',b.warehouses[0]?.name||'')||alpha:alpha;
 });
}

// Match sales to the same warehouse/SKU as stock; keep product units separate.
export function stockSalesTotals(orders:AppSnapshot['salesOrders'],currentStart:string,previousStart:string,today:string){
 const totals=new Map<string,{current:number;previous:number}>();
 for(const order of orders){
  if(order.status==='Cancelled')continue;
  const date=new Date(order.createdAt).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
  if(date<previousStart||date>today)continue;
  const key=JSON.stringify([order.warehouseId,order.productSku]);
  const value=totals.get(key)||{current:0,previous:0};
  if(date>=currentStart)value.current+=order.quantity;else value.previous+=order.quantity;
  totals.set(key,value);
 }
 return totals;
}
