import assert from "node:assert/strict";
import test from "node:test";
import type { AppSnapshot } from "@aapoorti-b2b/domain";
import { isWhatsAppWarehouseUser, whatsappWarehouseSnapshot, warehouseSalesmanIds } from "../src/warehouse-order-visibility.js";

test("warehouse visibility uses order origin, not product SKU or payment channel", () => {
  const snapshot = {
    salesOrders: [
      { id: "confirmed", cartId: "cart1", note: "WhatsApp confirmed order WAD-123" },
      { id: "linked", cartId: "cart2", note: "Edited note" },
      { id: "manual", cartId: "cart3", note: "WhatsApp payment received", productSku: "WA-TEST-SOAP-12" }
    ],
    deliveryDockets: [{ id: "d1", salesOrderId: "confirmed" }, { id: "d2", salesOrderId: "manual" }],
    deliveryConsignments: [{ id: "ok", docketIds: ["d1"] }, { id: "mixed", docketIds: ["d1", "d2"] }],
    deliveryTasks: [{ id: "ok", side: "Sales", linkedOrderIds: ["cart1"] }, { id: "mixed", side: "Sales", linkedOrderIds: ["cart1", "cart3"] }, { id: "purchase", side: "Purchase", linkedOrderIds: ["PO1"] }],
    payments: [{ side: "Sales", linkedOrderId: "cart3" }, { side: "Purchase", linkedOrderId: "PO1" }],
    ledgerEntries: [{ side: "Sales", linkedOrderId: "cart3" }],
    salesReturns: [{ linkedOrderId: "cart3" }], probationarySales: [{ salesOrderId: "manual" }],
    notes: [{ entityId: "cart3" }, { entityId: "mixed" }, { entityId: "cart1" }]
  } as unknown as Omit<AppSnapshot, "metrics">;
  const visible = whatsappWarehouseSnapshot(snapshot, new Set(["cart2"]));
  assert.deepEqual(visible.salesOrders.map((o) => o.id), ["confirmed", "linked"]);
  assert.deepEqual(visible.deliveryTasks.map((o) => o.id), ["ok", "purchase"]);
  assert.deepEqual(visible.deliveryConsignments.map((o) => o.id), ["ok"]);
  assert.equal(visible.deliveryDockets.length, 1);
  assert.equal(visible.payments.length, 1);
  assert.equal(visible.ledgerEntries.length, 0);
  assert.equal(visible.salesReturns.length, 0);
  assert.equal(visible.probationarySales.length, 0);
  assert.deepEqual(visible.notes.map((n) => n.entityId), ["cart1"]);
  assert.equal(snapshot.salesOrders.length, 3);
});

test("applies to warehouse accounts, including legacy roles, while preserving admin access", () => {
  assert.equal(isWhatsAppWarehouseUser({ role: "Warehouse Manager", roles: [] }), true);
  assert.equal(isWhatsAppWarehouseUser({ role: "Sales", roles: ["Warehouse Manager"] }), true);
  assert.equal(isWhatsAppWarehouseUser({ role: "Admin", roles: ["Warehouse Manager"] }), false);
  assert.equal(isWhatsAppWarehouseUser({ role: "Sales", roles: ["Sales"] }), false);
  assert.equal(isWhatsAppWarehouseUser(), false);
});

test('new managed-sales orders join the warehouse queue without exposing unrelated historical orders',()=>{
 const snapshot={salesOrders:[{id:'new',cartId:'C1',salesmanId:34,note:'B2B sales'},{id:'old',cartId:'C2',salesmanId:1,note:'Old history'}],deliveryDockets:[{id:'D1',salesOrderId:'new'},{id:'D2',salesOrderId:'old'}],deliveryConsignments:[],deliveryTasks:[],payments:[],ledgerEntries:[],salesReturns:[],probationarySales:[],notes:[]} as any;
 const visible=whatsappWarehouseSnapshot(snapshot,new Set(),new Set([34]));assert.deepEqual(visible.salesOrders.map((o:any)=>o.id),['new']);assert.deepEqual(visible.deliveryDockets.map((d:any)=>d.id),['D1']);assert.equal(snapshot.salesOrders.length,2);
});

test('Sudhir queue includes the shared s coffee bill even with no WhatsApp origin',()=>{
 const users=[{id:4454,username:'s',role:'Sales',roles:['Sales']},{id:3807,username:'sudhir',role:'Warehouse Manager',roles:['Warehouse Manager']},{id:34,username:'amar',role:'Sales',roles:['Sales']},{id:1,username:'legacy',role:'Sales',roles:['Sales']}] as any;
 const source={salesOrders:[{id:'SO-1796817068-730',cartId:'SCART-1796817067-783',salesmanId:4454,note:'Probationary shortage recorded',productSku:'WA-TEST-COFFEE-5'},{id:'named',cartId:'NAMED',salesmanId:34,note:''},{id:'old',cartId:'OLD',salesmanId:1,note:''}],deliveryDockets:[],deliveryConsignments:[],deliveryTasks:[],payments:[],ledgerEntries:[],salesReturns:[],probationarySales:[],notes:[]} as any;
 assert.deepEqual([...warehouseSalesmanIds(users)],[4454,34]);const visible=whatsappWarehouseSnapshot(source,new Set(),warehouseSalesmanIds(users));assert.deepEqual(visible.salesOrders.map((o:any)=>o.id),['SO-1796817068-730','named']);assert.equal(source.salesOrders.length,3);
});
