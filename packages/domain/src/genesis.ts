import type { AppSnapshot, AppUser } from "./index.js";

export const genesisOperators = [
  { username: "pathak", fullName: "Mr. Pathak" },
  { username: "sita", fullName: "Miss Seeta" },
  { username: "maroof", fullName: "Miss Maroof" },
] as const;
export const genesisDestinations = ["New Market", "Kolar", "Awadhpuri", "Indrapuri", "Kohefiza"] as const;
export function isGenesisOperator(user: Pick<AppUser, "role" | "roles"> | null | undefined) {
  return Boolean(user && [user.role, ...(user.roles || [])].includes("Genesis Operator"));
}
export function canUseGenesis(user: Pick<AppUser, "username" | "role" | "roles">) {
  if (isGenesisOperator(user)) return genesisOperators.some(operator => operator.username === user.username.toLowerCase());
  return [user.role, ...(user.roles || [])].includes("Admin");
}
export function emptyGenesisB2bSnapshot(): AppSnapshot {
  return {
    metrics: { productCount: 0, partyCount: 0, activeUsers: 0, pendingPurchasePayments: 0, pendingSalesPayments: 0, partialReceipts: 0, flaggedReceipts: 0, availableInventoryUnits: 0, openSalesOrders: 0, liveDeliveryTasks: 0 },
    settings: { paymentMethods: [], deliveryCharge: { model: "Fixed", amount: 0 } },
    users: [], warehouses: [], products: [], counterparties: [], purchaseOrders: [], salesOrders: [], purchaseReturns: [], salesReturns: [], probationarySales: [], payments: [], receiptChecks: [], inventoryLots: [], stockSummary: [], ledgerEntries: [], deliveryTasks: [], deliveryDockets: [], deliveryConsignments: [], goodsWarrants: [], notes: [],
  };
}
export type GenesisProduct = { barcode: string; article: string; mrp: number; rsp: number; closingQuantity: number; availableQuantity?: number; dispatchedQuantity?: number; hsn: null; uom: null; sourceSheet: string; sourceRow: number };
export type GenesisStock = { datasetId: string | null; items: { barcode: string; availableQuantity: number; dispatchedQuantity: number }[]; totalAvailableQuantity: number };
export type GenesisDataset = { id: string; sourceFile: string; sha256: string; importedAt: string; importedBy: string; importedById?: number; importedByUsername?: string; itemCount: number; totalClosingQuantity: number; stockDatasetId?: string; totalAvailableQuantity?: number; items: GenesisProduct[] };
export type GenesisDcoLine = GenesisProduct & { quantity: number; amount: number };
export type GenesisDco = { id: string; number: string; source: "GP"; destination: string; createdAt: string; createdBy: string; createdById: number; createdByUsername?: string; datasetId: string; stockDatasetId?: string; draftId?: string; remarks: string; lines: GenesisDcoLine[]; totalQuantity: number; totalAmount: number };
export type GenesisDraft = {
  id: string; datasetId: string; destination: string; status: "In Progress" | "On Hold" | "Completed";
  lines: { barcode: string; quantity: number }[]; remarks: string; version: number;
  createdAt: string; updatedAt: string; createdBy: string; createdById: number; createdByUsername: string; dcoId?: string;
};
export type GenesisDraftEvent = { id: string; action: string; actor: string; actorUsername: string; actorId: number; at: string; before: GenesisDraft | null; after: GenesisDraft };
