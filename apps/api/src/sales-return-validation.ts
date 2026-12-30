import type { PoolClient } from 'pg';
import { isManagedSalesAccount, type AppUser } from '@aapoorti-b2b/domain';
function validateReason(reason: string) {
 if (!['Normal','Expired','Rate Difference','Damage','Quality Issue','Wrong Item','Excess Quantity','Other'].includes(reason)) {
  throw Error('Choose a valid return reason.');
 }
}
export function salesReturnStock(reason: string, quantity: number) {
 validateReason(reason);
 const condition = reason === 'Damage' || reason === 'Expired' ? reason : 'Normal';
 const blocked = condition !== 'Normal';
 return {condition, available: blocked ? 0 : quantity, blocked: blocked ? quantity : 0, status: blocked ? 'Blocked' : 'Available'};
}
type Input={mode:string;linkedOrderId?:string;shopId:string;warehouseId:string;lines:{linkedOrderLineId?:string;productSku:string;quantity:number;rate:number;reason:string}[]};
export async function validateLinkedSalesReturn(c:Pick<PoolClient,'query'>,input:Input,user:Pick<AppUser,'id'|'username'|'role'|'roles'>,authorizedLines?:ReadonlySet<string>){
 const managed=isManagedSalesAccount(user);
 if(managed&&input.mode!=='Adhoc')throw Error('Choose one of your own sales orders for this return.');
 for(const line of input.lines) validateReason(line.reason);
 if(input.mode!=='Adhoc')return;
 if(!input.linkedOrderId||!input.lines.length)throw Error('Choose a sales order and return items.');
 const ids=input.lines.map(line=>line.linkedOrderLineId||'');
 if(ids.some(id=>!id)||new Set(ids).size!==ids.length)throw Error('Select each sales order item once.');
 // Serialize all returns of the same source lines before reading prior totals.
 const sources=(await c.query('SELECT * FROM sales_orders WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[ids])).rows;
 for(const line of input.lines){
  const source=sources.find(row=>row.id===line.linkedOrderLineId);
  if(!source||String(source.cart_id||source.id)!==input.linkedOrderId)throw Error('Return item does not belong to the selected SO.');
  if(managed&&Number(source.salesman_id)!==user.id&&!authorizedLines?.has(source.id))throw Error('You can return only your own sales orders.');
  if(source.status==='Cancelled')throw Error('Cancelled sales cannot be returned.');
  if(source.shop_id!==input.shopId||source.warehouse_id!==input.warehouseId||source.product_sku!==line.productSku)throw Error('Return customer, warehouse or product does not match the sale.');
  if(!Number.isFinite(line.quantity)||line.quantity<=0||!Number.isFinite(line.rate)||line.rate<0)throw Error('Enter a valid positive return quantity and rate.');
  if(managed&&Math.abs(line.rate-Number(source.rate))>0.00001)throw Error('Use the original sales rate for this return.');

  const returned=Number((await c.query('SELECT COALESCE(SUM(quantity),0) AS quantity FROM sales_returns WHERE linked_order_line_id=$1',[line.linkedOrderLineId])).rows[0].quantity);
  const remaining=Math.max(0,Number(source.quantity)-returned);
  if(line.quantity>remaining+0.0000001)throw Error(`Return quantity exceeds remaining returnable quantity ${remaining} for ${line.productSku}.`);
 }
}
