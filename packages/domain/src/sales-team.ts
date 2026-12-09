import type { AppSnapshot, AppUser } from "./index.js";
type Identity = Pick<AppUser, "id" | "username" | "role"> & Partial<Pick<AppUser, "roles">>;
export const salesTeamLogins = ["s1", "s2", "s3", "s4", "amar", "ashish", "gaurav", "sachin"] as const;
export function isSalesTeamManager(user?: Partial<Identity> | null) {
  return user?.username?.toLowerCase() === "sm" && (user.roles || [user.role]).includes("Sales");
}
export function isManagedSalesAccount(user?: Partial<Identity> | null) {
  return Boolean(user && (user.roles || [user.role]).includes("Sales") && (isSalesTeamManager(user) || salesTeamLogins.some(name => name === user.username)));
}
/** Reservation policy is independent of legacy menus and historical record visibility. */
export function isStockControlledSalesAccount(user?: Partial<Identity> | null) {
  return isManagedSalesAccount(user) || Boolean(user?.username?.toLowerCase()==='s' && (user.roles || [user.role]).includes('Sales'));
}
/** Scope records by immutable user ID. Names are display text, never ownership. */
export function scopeSalesTeamSnapshot<T extends Omit<AppSnapshot, "metrics">>(snapshot: T, user?: Partial<Identity> | null): T {
  if (!isManagedSalesAccount(user) || (user?.roles || [user?.role]).includes("Admin")) return snapshot;
  const ids = new Set(snapshot.users.filter(person => person.id === user?.id || (isSalesTeamManager(user) && (person.username === "s" || salesTeamLogins.some(name => name === person.username)))).map(person => person.id));
  const orders = snapshot.salesOrders.filter(order => ids.has(order.salesmanId));
  const links = new Set(orders.flatMap(order => [order.id, order.cartId].filter(Boolean) as string[]));
  const shops = new Set(orders.map(order => order.shopId));
  return { ...snapshot,
    users: snapshot.users.filter(person => ids.has(person.id)),
    counterparties: snapshot.counterparties.filter(party => party.type === "Shop"),
    purchaseOrders: [], purchaseReturns: [], receiptChecks: [], goodsWarrants: [],
    salesOrders: orders,
    salesReturns: snapshot.salesReturns.filter(item => Boolean(item.linkedOrderId && links.has(item.linkedOrderId))),
    // This historical ledger is rendered only by Accounts, not the managed
    // sales workspace. Keep it in Accounts/Admin reports instead of sending
    // years of unused shortage rows on every salesperson refresh.
    probationarySales: [],
    payments: snapshot.payments.filter(item => item.side === "Sales" && links.has(item.linkedOrderId)),
    ledgerEntries: snapshot.ledgerEntries.filter(item => item.side === "Sales" && links.has(item.linkedOrderId)),
    deliveryTasks: [], deliveryDockets: [], deliveryConsignments: [],
    notes: snapshot.notes.filter(item => links.has(item.entityId) || (item.entityType === "Party" && shops.has(item.entityId)))
  };
}
