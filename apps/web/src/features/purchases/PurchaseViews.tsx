import { ProductRows } from "../../app/productRows";
import { PurchaseOrderRemarks } from "./PurchaseOrderRemarks";
import { canUseBulkProcess } from "@aapoorti-b2b/domain";
import { BulkClosePurchaseOrders } from "./BulkClosePurchaseOrders";
import {PaginatedList} from "../../components/PaginatedList";
import {CopyOrderReference} from "../../components/CopyOrderReference";
import type {
AppSnapshot,
AppUser,
Counterparty,
PaymentMode,
PurchaseOrder
} from "@aapoorti-b2b/domain";
import { useEffect,useState } from "react";
import { LabelWithBadge,Panel,PendingBadge } from "../../components/ui";
import { CatalogOrderView,type CatalogOrderViewProps } from "../catalog/CatalogOrderView";
import { OrderProductSelect } from "../../components/OrderProductSelect";
import { productDisplayLabel } from "../catalog/catalogUtils";

import {
API_BASE,
calculateTaxPreview,
dateKeyInRange,
downloadPurchaseInvoicePdf,
downloadStatusWorkbook,
downloadReportPdf,
findPurchaseOrderByPublicId,
groupNewestCreatedAt,
groupPurchaseOrders,
GstRateInput,
indiaDateKey,
indiaYesterdayDateKey,
isOpenPurchaseOrder,
normalizeDateRange,
OrderQrCard,
OrderQrTarget,
printPurchaseInvoice,
productNameBySku,
productNamesSummary,
purchaseCartDraftSignature,
purchaseCartEditState,
purchaseDeliveryStatus,
purchaseDeliveryTask,
purchaseLedgerByOrder,
purchaseNeedsInternalPickup,
purchaseOrderExportHeaders,
purchaseOrderExportRows,
purchaseOrderPublicTotal,
purchasePaymentExportHeaders,
purchasePaymentExportRows,
purchasePaymentStatus,
purchaseWarehouseStatus,
purchaseWorkflowStatus,
sharePurchaseInvoicePdf,
statusPillClass,
TaxModeInput,
userRoleList,
workspaceStorageKey
} from "../../app/shared";

export function PurchaserPurchaseWorkspace({
  snapshot,
  currentUser,
  products,
  suppliers,
  warehouses,
  paymentMethods,
  stockSummary,
  purchaseOrders,
  orderForm,
  setOrderForm,
  onCreateParty,
  onUploadProof,
  onSubmit,
  searchRequestToken,
  initialUpdateOrderId,
  onUpdateCart,
  onExitEditor,
  onEditorDirtyChange
}: {
  snapshot: AppSnapshot;
  currentUser: AppUser;
  products: AppSnapshot["products"];
  suppliers: Counterparty[];
  warehouses: AppSnapshot["warehouses"];
  paymentMethods: AppSnapshot["settings"]["paymentMethods"];
  stockSummary: AppSnapshot["stockSummary"];
  purchaseOrders: AppSnapshot["purchaseOrders"];
  orderForm: any;
  setOrderForm: React.Dispatch<React.SetStateAction<any>>;
  onCreateParty: (body: Omit<Counterparty, "id" | "createdBy" | "createdAt">) => Promise<Counterparty | null>;
  onUploadProof: (file: File) => Promise<unknown>;
  onSubmit: CatalogOrderViewProps["onSubmit"];
  searchRequestToken?: number;
  initialUpdateOrderId?: string;
  onExitEditor: () => void;
  onEditorDirtyChange: (dirty: boolean) => void;
  onUpdateCart: (orderId: string, body: {
    paymentMode: PaymentMode;
    cashTiming?: string;
    deliveryMode: "Dealer Delivery" | "Self Collection";
    note: string;
    status: PurchaseOrder["status"];
    lines: Array<{
      id?: string;
      productSku: string;
      warehouseId?: string;
      quantityOrdered: number;
      rate: number;
      taxableAmount: number;
      gstRate: "NA" | 0 | 5 | 12 | 18 | 40;
      gstAmount: number;
      taxMode: "NA" | "Exclusive" | "Inclusive";
    }>;
  }) => Promise<boolean | void>;
}) {
  useEffect(() => {
    if (!initialUpdateOrderId) onEditorDirtyChange(false);
  }, [initialUpdateOrderId, onEditorDirtyChange]);

  return (
    <section className="module-stack">
      {initialUpdateOrderId ? <PurchaseCartEditor
        snapshot={snapshot}
        currentUser={currentUser}
        onUpdateCart={onUpdateCart}
        initialOrderId={initialUpdateOrderId}
        onExit={onExitEditor}
        onDirtyChange={onEditorDirtyChange}
      /> : <CatalogOrderView
        snapshot={snapshot}
        mode="purchase"
        title="New Purchase"
        eyebrow="Create supplier order"
        products={products}
        parties={suppliers}
        warehouses={warehouses}
        paymentMethods={paymentMethods}
        stockSummary={stockSummary}
        purchaseOrders={purchaseOrders}
        orderForm={orderForm}
        setOrderForm={setOrderForm}
        persistKey={workspaceStorageKey(currentUser.id, "purchase-catalog")}
        searchRequestToken={searchRequestToken}
        onCreateParty={onCreateParty}
        onUploadProof={onUploadProof}
        onSubmit={onSubmit}
        rightPanel={null}
      />}
    </section>
  );
}

export function PurchaserPurchaseSummary({ snapshot, currentUser, orders, bulkCloseToken, onUpdatePo, onOpenStatus, onLoadDateRange }: { snapshot: AppSnapshot; currentUser?: AppUser; bulkCloseToken?: string; orders: AppSnapshot["purchaseOrders"]; onUpdatePo?: (orderId: string) => void; onOpenStatus?: (target: OrderQrTarget) => void; onLoadDateRange?: (range: { fromDate: string; toDate: string }) => void }) {
  const allGroups = groupPurchaseOrders(orders).sort((left, right) => groupNewestCreatedAt(right.lines) - groupNewestCreatedAt(left.lines));
  const todayDate = indiaDateKey();
  const yesterdayDate = indiaYesterdayDateKey();
  const last7FromDate = indiaDateKey(new Date(new Date(`${todayDate}T00:00:00`).setDate(new Date(`${todayDate}T00:00:00`).getDate() - 6)));
  const completedPayments = snapshot.payments
    .filter((item) => item.side === "Purchase" && (item.verificationStatus === "Verified" || item.verificationStatus === "Resolved"))
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
  const [openGroupId, setOpenGroupId] = useState("");
  const [viewMode, setViewMode] = useState<"orders" | "history" | "payments">("orders");
  const [bulkCloseOpen, setBulkCloseOpen] = useState(false);
  const canBulkClose = currentUser && canUseBulkProcess(currentUser) && userRoleList(currentUser).some(role => role === "Purchaser" || role === "Admin");
  const [openPaymentId, setOpenPaymentId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [datePreset, setDatePreset] = useState<"all" | "last7" | "today" | "yesterday" | "custom">("last7");
  const [selectedFromDate, setSelectedFromDate] = useState(last7FromDate);
  const [selectedToDate, setSelectedToDate] = useState(indiaDateKey());
  const [customDateOpen, setCustomDateOpen] = useState(false);
  const [customFromDraft, setCustomFromDraft] = useState(indiaDateKey());
  const [customToDraft, setCustomToDraft] = useState(indiaDateKey());
  const activeRange = datePreset === "all"
    ? { fromDate: "0001-01-01", toDate: todayDate }
    : datePreset === "last7"
    ? { fromDate: last7FromDate, toDate: todayDate }
    : datePreset === "today"
    ? { fromDate: todayDate, toDate: todayDate }
    : datePreset === "yesterday"
      ? { fromDate: yesterdayDate, toDate: yesterdayDate }
      : normalizeDateRange(selectedFromDate, selectedToDate);
  const groups = allGroups.filter((group) =>
    dateKeyInRange(indiaDateKey(new Date(groupNewestCreatedAt(group.lines))), activeRange.fromDate, activeRange.toDate)
  );
  const isFinished = (group: typeof groups[number]) => group.lines.every(line => ["Received", "Closed", "Cancelled"].includes(line.status));
  const pickupPendingCount = groups.filter((group) => !isFinished(group) && !purchaseDeliveryTask(snapshot, group.id) && purchaseNeedsInternalPickup(group.lines)).length;
  const receivingPendingCount = groups.filter((group) => !isFinished(group)).length;
  const paymentPendingCount = groups.filter((group) => ["Pending", "Partial", "Cash With Delivery"].includes(purchasePaymentStatus(snapshot, group.id))).length;
  const filteredGroups = groups.filter((group) => {
    return isFinished(group) === (viewMode === "history")
      && `${group.lines[0]?.orderNumber||""} ${group.id} ${group.lines[0]?.supplierName || ""} ${group.lines.map((line) => line.productSku).join(" ")}`.toLowerCase().includes(searchText.trim().toLowerCase());
  });
  const filteredCompletedPayments = completedPayments.filter((payment) => {
    const order = findPurchaseOrderByPublicId(snapshot.purchaseOrders, payment.linkedOrderId);
    return dateKeyInRange(indiaDateKey(payment.createdAt), activeRange.fromDate, activeRange.toDate) && `${payment.linkedOrderId} ${order?.supplierName || ""} ${payment.referenceNumber || ""} ${payment.utrNumber || ""}`.toLowerCase().includes(searchText.trim().toLowerCase());
  });
  const purchaseExportHeaders = viewMode !== "payments" ? purchaseOrderExportHeaders() : purchasePaymentExportHeaders();
  const purchaseExportRowsData = () => viewMode !== "payments" ? purchaseOrderExportRows(snapshot, filteredGroups) : purchasePaymentExportRows(snapshot, filteredCompletedPayments);
  const purchaseExportTitle = viewMode !== "payments" ? "Purchase Orders Report" : "Purchase Payments Report";
  const purchaseExportPrefix = viewMode !== "payments" ? "purchase-orders" : "purchase-payments";

  return (
    <section className="collapse-stack order-command-center purchase-command-center">
      {bulkCloseOpen && bulkCloseToken && <BulkClosePurchaseOrders
        suppliers={snapshot.counterparties.filter(party => party.type === "Supplier")}
        token={bulkCloseToken} fromDate={activeRange.fromDate} toDate={activeRange.toDate}
        onBack={() => setBulkCloseOpen(false)} onClosed={() => onLoadDateRange?.(activeRange)}
      />}
      <header className="order-command-header">
        <div>
          <span className="eyebrow">Procurement operations</span>
          <h2>Purchase control center</h2>

        </div>
        <div className="order-command-kpis">
          <div><span>Orders</span><strong>{filteredGroups.length}</strong></div>
          <div><span>Receiving</span><strong>{receivingPendingCount}</strong></div>
          <div><span>Payments</span><strong>{paymentPendingCount}</strong></div>
        </div>
      </header>
      <div className="summary-switch-bar">
        <button className={viewMode === "orders" ? "tab-button active" : "tab-button"} type="button" onClick={() => setViewMode("orders")}>Pending POs</button>
        <button className={viewMode === "history" ? "tab-button active" : "tab-button"} type="button" onClick={() => setViewMode("history")}>PO history</button>
        {canBulkClose && bulkCloseToken && <button className="ghost-button" type="button" onClick={() => setBulkCloseOpen(true)}>Quick PO close</button>}
        <button className={viewMode === "payments" ? "tab-button active" : "tab-button"} type="button" onClick={() => setViewMode("payments")}><LabelWithBadge label="Payments" count={paymentPendingCount} /></button>
      </div>
      <section className="order-control-surface">
      <div className="date-filter-strip">
        <button className={datePreset === "all" ? "date-filter-pill active" : "date-filter-pill"} type="button" onClick={() => { setDatePreset("all"); onLoadDateRange?.({ fromDate: "0001-01-01", toDate: todayDate }); }}>All dates</button>
        <button className={datePreset === "last7" ? "date-filter-pill active" : "date-filter-pill"} type="button" onClick={() => { setDatePreset("last7"); setSelectedFromDate(last7FromDate); setSelectedToDate(todayDate); onLoadDateRange?.({ fromDate: last7FromDate, toDate: todayDate }); }}>Last 7 days</button>
        <button className={datePreset === "today" ? "date-filter-pill active" : "date-filter-pill"} type="button" onClick={() => { setDatePreset("today"); setSelectedFromDate(todayDate); setSelectedToDate(todayDate); onLoadDateRange?.({ fromDate: todayDate, toDate: todayDate }); }}>Today</button>
        <button className={datePreset === "yesterday" ? "date-filter-pill active" : "date-filter-pill"} type="button" onClick={() => { setDatePreset("yesterday"); setSelectedFromDate(yesterdayDate); setSelectedToDate(yesterdayDate); onLoadDateRange?.({ fromDate: yesterdayDate, toDate: yesterdayDate }); }}>Yesterday</button>
        <button className={datePreset === "custom" ? "date-filter-pill active" : "date-filter-pill"} type="button" onClick={() => { setCustomFromDraft(activeRange.fromDate); setCustomToDraft(activeRange.toDate); setCustomDateOpen(true); }}>Custom Date</button>
      </div>
      <article className="list-card date-range-card">
        <div className="payment-meta-grid">
          <div><span className="small-label">From</span><strong>{datePreset === "all" ? "Beginning" : activeRange.fromDate}</strong></div>
          <div><span className="small-label">To</span><strong>{activeRange.toDate}</strong></div>
        </div>
      </article>
      <div className="form-grid">
        <label className="wide-field">Search PO / supplier<input value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="PO number or supplier name" /></label>
      </div>
      <div className="payment-card-actions">
        <button className="ghost-button" type="button" onClick={() => downloadStatusWorkbook(purchaseExportPrefix, purchaseExportHeaders, purchaseExportRowsData(), activeRange.fromDate, activeRange.toDate)}>Download Excel (status sheets)</button>
        <button className="ghost-button" type="button" onClick={() => downloadReportPdf(purchaseExportTitle, purchaseExportPrefix, purchaseExportHeaders, purchaseExportRowsData(), activeRange.fromDate, activeRange.toDate, [viewMode !== "payments" ? `Orders: ${filteredGroups.length}` : `Payments: ${filteredCompletedPayments.length}`])}>Download PDF</button>
      </div>
      </section>
      {viewMode !== "payments" ? <>
      {groups.length > 0 ? <article className="list-card purchase-summary-stats order-kpi-strip">
        <div className="payment-meta-grid">
          <div><span className="small-label">Pickup queue</span><strong className="summary-stat-value"><span>Pickup pending</span><PendingBadge count={pickupPendingCount} /></strong></div>
          <div><span className="small-label">Warehouse queue</span><strong className="summary-stat-value"><span>Receiving</span><PendingBadge count={receivingPendingCount} /></strong></div>
          <div><span className="small-label">Accounts follow-up</span><strong className="summary-stat-value"><span>Payment pending</span><PendingBadge count={paymentPendingCount} /></strong></div>
        </div>
      </article> : null}
      {filteredGroups.length === 0 ? <Panel title="Purchases" eyebrow="Your purchase orders"><div className="empty-card">No purchase orders matched the selected filters. Choose All dates to include older POs.</div></Panel> : <Panel title="Purchases" eyebrow="Your purchase orders">
        <div className="stack-list purchase-summary-scroll">
          {<PaginatedList items={filteredGroups} resetKey={JSON.stringify([viewMode,searchText,activeRange.fromDate,activeRange.toDate])} getKey={item=>String(item.id)} searchable={false} renderItem={(group) => {
            const first = group.lines[0];
            const editState = currentUser ? purchaseCartEditState(snapshot, group.id, currentUser) : { editable: false, reason: "Open PO to update." };
            const cancelled = group.lines.every((line) => line.status === "Cancelled");
            const closed = !cancelled && group.lines.every(line => line.status === "Closed" || line.status === "Cancelled");
            const expanded = !cancelled && openGroupId === group.id;
            return (
              <article className={`list-card purchase-summary-card${cancelled ? " order-is-cancelled" : ""}`} key={group.id}>
                <button className="purchase-summary-toggle" type="button" disabled={cancelled} aria-expanded={expanded} onClick={() => setOpenGroupId((current) => current === group.id ? "" : group.id)}>
                  <div className="payment-update-head">
                    <div>
                      <strong>{first?.supplierName || "Supplier"}{group.lines.length > 1 ? ` +${group.lines.length - 1}` : ""}</strong>
                      <p><CopyOrderReference value={group.lines[0]?.orderNumber||group.id} showButton={false}/> {cancelled ? <span className="cancelled-order-label">CANCELLED</span> : null}</p>
                    </div>
                    {!cancelled ? <span className="order-detail-action">{expanded ? "Hide details" : "View details"}<b aria-hidden="true">{expanded ? "↑" : "↓"}</b></span> : null}
                  </div>
                  <div className="order-card-vitals">
                    <div><span>Order value</span><strong>INR {group.lines.reduce((sum, line) => sum + line.totalAmount, 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong></div>
                    <div><span>Items</span><strong>{group.lines.length}</strong></div>
                    <div><span>Created</span><strong>{new Date(groupNewestCreatedAt(group.lines)).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</strong></div>
                  </div>
                  {cancelled ? <span className="cancelled-order-label">Cancelled order</span> : <div className="purchase-status-chips top-gap">
                    <span className={`status-pill ${isFinished(group) ? statusPillClass("Received") : "status-pending"}`}>{closed ? "Closed" : isFinished(group) ? "Received" : "PO"}</span>
                    <span className={`status-pill ${statusPillClass(purchaseDeliveryStatus(snapshot, group.id))}`}>{purchaseDeliveryStatus(snapshot, group.id)}</span>
                    <span className={`status-pill ${statusPillClass(`Payment ${purchasePaymentStatus(snapshot, group.id)}`)}`}>{purchasePaymentStatus(snapshot, group.id)}</span>
                  </div>}
                </button>
                {expanded ? <div className="payment-meta-grid top-gap"><div className="wide-field"><CopyOrderReference value={group.lines[0]?.orderNumber||group.id}/></div>
                  <div><span className="small-label">Supplier</span><strong>{first?.supplierName || "Supplier"}</strong></div>
                  <ProductRows products={snapshot.products} lines={group.lines} />
                  <div><span className="small-label">Mode</span><strong>{first?.deliveryMode || "-"}</strong></div>
                  <div><span className="small-label">Delivery</span><strong>{purchaseDeliveryStatus(snapshot, group.id)}</strong></div>
                  <div><span className="small-label">Payment</span><strong>{purchasePaymentStatus(snapshot, group.id)}</strong></div>
                  <div><span className="small-label">Total</span><strong>{group.lines.reduce((sum, line) => sum + line.totalAmount, 0).toFixed(2)}</strong></div>
                  <div><span className="small-label">Warehouse</span><strong>{purchaseWarehouseStatus(group.lines)}</strong></div>
                  <PurchaseOrderRemarks lines={group.lines} />
                  <div className="payment-card-actions wide-field top-gap">
                    {editState.editable && onUpdatePo ? <button className="primary-button" type="button" onClick={() => onUpdatePo(group.id)}>Update PO</button> : <span className="small-label">{editState.reason}</span>}
                    <button className="ghost-button" type="button" onClick={() => void printPurchaseInvoice(snapshot, group)}>Print PO</button>
                    <button className="ghost-button" type="button" onClick={() => void sharePurchaseInvoicePdf(snapshot, group)}>WhatsApp Share</button>
                    <button className="ghost-button" type="button" onClick={() => downloadPurchaseInvoicePdf(snapshot, group)}>Download PDF</button>
                  </div>
                  {onOpenStatus ? <div className="wide-field">
                    <OrderQrCard target={{ side: "Purchase", orderId: group.id }} title="PO status QR" onOpenStatus={onOpenStatus} />
                  </div> : null}
                </div> : null}
              </article>
            );
          }}/>}
        </div>
      </Panel>}
      </> : <Panel title="Settled Payments" eyebrow="Purchase proofs">
        <div className="stack-list payment-update-list">
          {filteredCompletedPayments.length === 0 ? <div className="empty-card">No settled purchase payments matched the selected filters.</div> : <PaginatedList items={filteredCompletedPayments} getKey={item=>String(item.id)} searchable={false} renderItem={(payment) => {
            const order = findPurchaseOrderByPublicId(snapshot.purchaseOrders, payment.linkedOrderId);
            const invoiceGroup = groupPurchaseOrders(snapshot.purchaseOrders).find((group) => group.id === payment.linkedOrderId);
            const proofUrl = payment.proofName ? `${API_BASE}/uploads/payment-proofs/${payment.proofName}` : "";
            const expanded = openPaymentId === payment.id;
            return <article className="list-card payment-update-card" key={payment.id}>
              <div className="payment-update-head">
                <div>
                  <strong>{payment.linkedOrderId}</strong>
                  <p>{order?.supplierName || "Supplier"} · {payment.mode}</p>
                </div>
                <span className="status-pill status-completed">{payment.amount.toFixed(2)}</span>
              </div>
              <div className="payment-card-actions top-gap">
                <button className="ghost-button" type="button" onClick={() => setOpenPaymentId((current) => current === payment.id ? "" : payment.id)}>{expanded ? "Hide details" : "Expand"}</button>
              </div>
              {expanded ? <div className="payment-meta-grid top-gap"><div className="wide-field"><CopyOrderReference value={payment.linkedOrderId}/></div>
                <div><span className="small-label">Payment</span><strong>{payment.verificationStatus}</strong></div>
                <div><span className="small-label">Reference</span><strong>{payment.referenceNumber || "Pending"}</strong></div>
                <div><span className="small-label">UTR</span><strong>{payment.utrNumber || "-"}</strong></div>
                <div><span className="small-label">Supplier</span><strong>{order?.supplierName || "Supplier"}</strong></div>
                <div className="wide-field"><span className="small-label">Note</span><strong>{payment.verificationNote || "No note"}</strong></div>
                <div className="payment-card-actions wide-field bconnect-form-actions">
                  {proofUrl ? <a className="primary-button" href={proofUrl} target="_blank" rel="noreferrer">Open payment proof</a> : null}
                  {invoiceGroup ? <button className="ghost-button" type="button" onClick={() => void sharePurchaseInvoicePdf(snapshot, invoiceGroup)}>WhatsApp Share</button> : null}
                  {invoiceGroup ? <button className="ghost-button" type="button" onClick={() => downloadPurchaseInvoicePdf(snapshot, invoiceGroup)}>Download PDF</button> : null}
                </div>
              </div> : null}
            </article>;
          }}/>}
        </div>
      </Panel>}
      {customDateOpen ? <div className="cart-overlay" onClick={() => setCustomDateOpen(false)}>
        <div className="cart-sheet date-picker-sheet" onClick={(e) => e.stopPropagation()}>
          <div className="cart-head">
            <div>
              <h3>Select date range</h3>

            </div>
            <button type="button" className="ghost-button" onClick={() => setCustomDateOpen(false)}>Close</button>
          </div>
          <label>
            From
            <input type="date" value={customFromDraft} onChange={(e) => setCustomFromDraft(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={customToDraft} onChange={(e) => setCustomToDraft(e.target.value)} />
          </label>
          <div className="payment-card-actions">
            <button type="button" className="ghost-button" onClick={() => setCustomDateOpen(false)}>Cancel</button>
            <button type="button" className="primary-button" onClick={() => {
              const normalized = normalizeDateRange(customFromDraft || todayDate, customToDraft || customFromDraft || todayDate);
              setSelectedFromDate(normalized.fromDate);
              setSelectedToDate(normalized.toDate);
              setDatePreset("custom");
              setCustomDateOpen(false);
              onLoadDateRange?.(normalized);
            }}>Done</button>
          </div>
        </div>
      </div> : null}
    </section>
  );
}

export function PurchaseCartEditor({
  snapshot,
  currentUser,
  onUpdateCart,
  initialOrderId,
  onExit,
  onDirtyChange
}: {
  snapshot: AppSnapshot;
  currentUser: AppUser;
  initialOrderId?: string;
  onExit: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onUpdateCart: (orderId: string, body: {
    paymentMode: PaymentMode;
    cashTiming?: string;
    deliveryMode: "Dealer Delivery" | "Self Collection";
    note: string;
    status: PurchaseOrder["status"];
    lines: Array<{
      id?: string;
      productSku: string;
      warehouseId?: string;
      quantityOrdered: number;
      rate: number;
      taxableAmount: number;
      gstRate: "NA" | 0 | 5 | 12 | 18 | 40;
      gstAmount: number;
      taxMode: "NA" | "Exclusive" | "Inclusive";
    }>;
  }) => Promise<boolean | void>;
}) {
  const editableGroups = groupPurchaseOrders(
    snapshot.purchaseOrders.filter((order) =>
      isOpenPurchaseOrder(order) && (
      currentUser.role === "Admin"
      || userRoleList(currentUser).includes("Admin")
      || order.purchaserId === currentUser.id
      || order.purchaserName === currentUser.fullName
      )
    )
  ).sort((left, right) => groupNewestCreatedAt(right.lines) - groupNewestCreatedAt(left.lines));
  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId || editableGroups[0]?.id || "");
  const [draft, setDraft] = useState<{
    paymentMode: PaymentMode;
    cashTiming: string;
    deliveryMode: "Dealer Delivery" | "Self Collection";
    note: string;
    status: PurchaseOrder["status"];
    lines: Array<{
      clientKey: string;
      id?: string;
      productSku: string;
      warehouseId: string;
      quantityOrdered: string;
      rate: string;
      gstRate: GstRateInput;
      gstAmount: string;
      taxableAmount: string;
      taxMode: TaxModeInput;
    }>;
  } | null>(null);
  const [initialDraftState, setInitialDraftState] = useState("");

  const selectedGroup = editableGroups.find((group) => group.id === selectedOrderId) || (!selectedOrderId ? editableGroups[0] || null : null);
  const editState = selectedGroup ? purchaseCartEditState(snapshot, selectedGroup.id, currentUser) : { editable: false, reason: "No purchase carts available." };
  const draftDirty = Boolean(draft && initialDraftState && purchaseCartDraftSignature(draft) !== initialDraftState);

  function confirmDiscardChanges() {
    if (!draftDirty) return true;
    return window.confirm("Are you sure? This will undo all the changes.");
  }

  useEffect(() => {
    if (initialOrderId) setSelectedOrderId(initialOrderId);
  }, [initialOrderId]);

  useEffect(() => {
    if (editableGroups.length === 0) {
      if (selectedOrderId) setSelectedOrderId("");
      return;
    }
    if (!selectedOrderId) {
      setSelectedOrderId(editableGroups[0].id);
    }
  }, [editableGroups, selectedOrderId]);

  useEffect(() => {
    if (!selectedGroup) {
      setDraft(null);
      setInitialDraftState("");
      return;
    }
    const first = selectedGroup.lines[0];
    const nextDraft: NonNullable<typeof draft> = {
      paymentMode: first.paymentMode,
      cashTiming: first.cashTiming || "",
      deliveryMode: first.deliveryMode,
      note: first.note || "",
      status: first.status,
      lines: selectedGroup.lines.map((line) => ({
        id: line.id,
        clientKey: line.id,
        productSku: line.productSku,
        warehouseId: line.warehouseId,
        quantityOrdered: String(line.quantityOrdered),
        rate: String(line.rate),
        gstRate: String(line.gstRate === "NA" ? 0 : line.gstRate || 0) as GstRateInput,
        gstAmount: String(line.gstAmount),
        taxableAmount: String(line.taxableAmount),
        taxMode: line.taxMode === "NA" ? "Exclusive" : ((line.taxMode || "Exclusive") as TaxModeInput)
      }))
    };
    setSelectedOrderId((current) => current || selectedGroup.id);
    setDraft(nextDraft);
    setInitialDraftState(purchaseCartDraftSignature(nextDraft));
  }, [selectedGroup?.id]);

  useEffect(() => {
    onDirtyChange(draftDirty);
  }, [draftDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  function updateDraftLine(lineKey: string, updates: Partial<{
    productSku: string;
    quantityOrdered: string;
    rate: string;
    gstRate: GstRateInput;
    taxMode: TaxModeInput;
  }>) {
    onDirtyChange(true);
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        lines: current.lines.map((line) => {
          if (line.clientKey !== lineKey) return line;
          const productSku = updates.productSku ?? line.productSku;
          const quantityOrdered = updates.quantityOrdered ?? line.quantityOrdered;
          const rate = updates.rate ?? line.rate;
          const product = snapshot.products.find((item) => item.sku === productSku);
          const requestedGstRate = updates.gstRate ?? line.gstRate ?? String(product?.defaultGstRate === "NA" ? 0 : product?.defaultGstRate || 0) as GstRateInput;
          const gstRate = requestedGstRate === "NA" ? "0" : requestedGstRate;
          const fallbackTaxMode = product?.defaultTaxMode === "NA" ? "Exclusive" : (product?.defaultTaxMode || "Exclusive");
          const requestedTaxMode = updates.taxMode ?? (line.taxMode === "NA" ? fallbackTaxMode : line.taxMode);
          const taxMode = requestedTaxMode === "NA" ? "Exclusive" : requestedTaxMode;
          const totals = calculateTaxPreview(String(Math.max(0, Number(quantityOrdered || 0)) * Math.max(0, Number(rate || 0))), gstRate, taxMode);
          return {
            ...line,
            productSku,
            quantityOrdered,
            rate,
            gstRate,
            taxMode,
            taxableAmount: totals.taxableAmount,
            gstAmount: totals.gstAmount
          };
        })
      };
    });
  }

  function addDraftLine() {
    if (!selectedGroup) return;
    onDirtyChange(true);
    const fallbackProduct = snapshot.products[0];
    if (!fallbackProduct) return;
    const gstRate = String(fallbackProduct.defaultGstRate === "NA" ? 0 : fallbackProduct.defaultGstRate || 0) as GstRateInput;
    const taxMode = fallbackProduct.defaultTaxMode === "NA" ? "Exclusive" : fallbackProduct.defaultTaxMode;
    const totals = calculateTaxPreview("0", gstRate, taxMode);
    setDraft((current) => current ? {
      ...current,
      lines: [...current.lines, {
        clientKey: `po-${Date.now()}-${Math.random()}`,
        productSku: fallbackProduct.sku,
        warehouseId: selectedGroup.lines[0]?.warehouseId || "",
        quantityOrdered: "0",
        rate: "0",
        gstRate,
        gstAmount: totals.gstAmount,
        taxableAmount: totals.taxableAmount,
        taxMode
      }]
    } : current);
  }

  async function cancelPurchaseGroup() {
    if (!selectedGroup || !draft || !editState.editable) return;
    if (!window.confirm(`Cancel purchase order ${selectedGroup.id}?`)) return;
    const success = await onUpdateCart(selectedGroup.id, {
      paymentMode: draft.paymentMode,
      cashTiming: draft.paymentMode === "Cash" ? draft.cashTiming : undefined,
      deliveryMode: draft.deliveryMode,
      note: draft.note?.trim() ? `${draft.note.trim()} | Cancelled from update PO.` : "Cancelled from update PO.",
      status: "Cancelled",
      lines: draft.lines.map((line) => ({
        id: line.id,
        productSku: line.productSku,
        warehouseId: line.warehouseId,
        quantityOrdered: Number(line.quantityOrdered || 0),
        rate: Number(line.rate || 0),
        taxableAmount: Number(line.taxableAmount || 0),
        gstRate: line.gstRate === "NA" ? 0 : Number(line.gstRate || 0) as 0 | 5 | 12 | 18 | 40,
        gstAmount: Number(line.gstAmount || 0),
        taxMode: line.taxMode === "NA" ? "Exclusive" : line.taxMode
      }))
    });
    if (success !== false) {
      onDirtyChange(false);
      onExit();
    }
  }

  return (
    <Panel title="Update Purchase Order" eyebrow="Product amendment only">
      {editableGroups.length === 0 ? <div className="empty-card">No purchase carts available for edit.</div> : <>
        <form
          className="form-grid order-editor-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!selectedGroup || !draft || !editState.editable) return;
            const success = await onUpdateCart(selectedGroup.id, {
              paymentMode: draft.paymentMode,
              cashTiming: draft.paymentMode === "Cash" ? draft.cashTiming : undefined,
              deliveryMode: draft.deliveryMode,
              note: draft.note,
              status: draft.status,
              lines: draft.lines.map((line) => ({
                id: line.id,
                productSku: line.productSku,
                warehouseId: line.warehouseId,
                quantityOrdered: Number(line.quantityOrdered || 0),
                rate: Number(line.rate || 0),
                taxableAmount: Number(line.taxableAmount || 0),
                gstRate: line.gstRate === "NA" ? 0 : Number(line.gstRate || 0) as 0 | 5 | 12 | 18 | 40,
                gstAmount: Number(line.gstAmount || 0),
                taxMode: line.taxMode === "NA" ? "Exclusive" : line.taxMode
              }))
            });
            if (success !== false) {
              onDirtyChange(false);
              onExit();
            }
          }}
        >
          <label className="wide-field">
            Purchase cart
            <select value={selectedGroup?.id || ""} onChange={(e) => {
              const nextOrderId = e.target.value;
              if (nextOrderId === selectedOrderId) return;
              if (!confirmDiscardChanges()) return;
              setSelectedOrderId(nextOrderId);
            }}>
              {editableGroups.map((group) => <option key={group.id} value={group.id}>{`${group.lines[0]?.orderNumber||group.id} - ${group.lines[0]?.supplierName || "Supplier"}`}</option>)}
            </select>
          </label>
          {!selectedGroup && selectedOrderId ? <p className="message error wide-field">{`Purchase cart ${selectedOrderId} is not editable anymore. Open another PO from the list.`}</p> : null}
          {selectedGroup ? <>
            <div className="message-chip-grid wide-field">
              <span className="status-pill">{selectedGroup.lines[0]?.supplierName || "Supplier"}</span>
              <span className="status-pill">{selectedGroup.lines.length} product(s)</span>
              <span className="status-pill">{purchaseWorkflowStatus(snapshot, selectedGroup.id)}</span>
            </div>
            {!editState.editable ? <p className="message error wide-field">{editState.reason}</p> : null}

            <div className="wide-field compact-order-editor">
              <div className="compact-order-editor-head">
                <span>Action</span>
                <span>Product</span>
                <span>Qty</span>
                <span>Rate</span>
              </div>
              {draft?.lines.map((line, index) => {
                return (
                  <div className="compact-order-editor-row" data-product-sku={line.productSku} key={line.clientKey || line.id || `${line.productSku}-${index}`}>
                    <div className="compact-order-editor-actions">
                      <button className="order-add-button compact-icon-button" type="button" onClick={addDraftLine} disabled={!editState.editable || snapshot.products.length === 0} aria-label="Add product">+</button>
                      <button className="ghost-button compact-icon-button" type="button" onClick={() => { onDirtyChange(true); setDraft((current) => current ? { ...current, lines: current.lines.filter((item) => item !== line) } : current); }} disabled={!editState.editable || draft.lines.length <= 1} aria-label="Remove product">-</button>
                    </div>
                    <div className="compact-order-editor-product">
                      {!line.id ? <OrderProductSelect products={snapshot.products.map((product) => ({ sku: product.sku, label: productDisplayLabel(product) || product.sku }))} value={line.productSku} onChange={(productSku) => updateDraftLine(line.clientKey, { productSku })} disabled={!editState.editable} /> : <strong>{productNameBySku(snapshot.products, line.productSku)}</strong>}
                    </div>
                    <input type="number" step="any" min="0" aria-label="Quantity" value={line.quantityOrdered} onChange={(e) => updateDraftLine(line.clientKey, { quantityOrdered: e.target.value })} disabled={!editState.editable} />
                    <input type="number" step="any" min="0" aria-label="Rate" value={line.rate} onChange={(e) => updateDraftLine(line.clientKey, { rate: e.target.value })} disabled={!editState.editable} />
                  </div>
                );
              })}
            </div>
            <div className="payment-card-actions wide-field bconnect-form-actions" role="group" aria-label="Order actions"><button className="ghost-button" type="button" onClick={() => {
                if (!confirmDiscardChanges()) return;
                onDirtyChange(false);
                onExit();
              }}>Back</button>
              <button className="order-add-button" type="button" onClick={addDraftLine} disabled={!editState.editable || snapshot.products.length === 0}>Add product</button>
              <button className="primary-button" type="submit" disabled={!editState.editable}>Update purchase order</button>
              <button className="order-cancel-button" type="button" onClick={() => void cancelPurchaseGroup()} disabled={!editState.editable}>Cancel PO</button></div>
          </> : null}
        </form>
      </>}
    </Panel>
  );
}
