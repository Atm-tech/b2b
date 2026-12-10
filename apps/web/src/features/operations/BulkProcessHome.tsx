import { useMemo, useState } from "react";
import { canUseBulkProcess, type AppSnapshot, type AppUser } from "@aapoorti-b2b/domain";
import { indiaDateKey, userRoleList, type ViewKey } from "../../app/shared";
import { OrderDocumentUpload } from "../../components/OrderDocumentUpload";
import { WorkPage, WorkPageHome } from "../../components/WorkPage";
import { BulkClosePurchaseOrders } from "../purchases/BulkClosePurchaseOrders";

export function BulkProcessHome({ snapshot, user, token, views, onOpen, onChanged }: {
  snapshot: AppSnapshot;
  user: AppUser;
  token: string;
  views: ViewKey[];
  onOpen: (view: ViewKey) => void;
  onChanged: () => void;
}) {
  const roles = userRoleList(user);
  const isWarehouseManager = roles.includes("Warehouse Manager");
  const warehouseAccess = isWarehouseManager && Boolean(user.warehouseIds?.length);
  const canClose = roles.includes("Admin") || roles.includes("Purchaser") || warehouseAccess;
  const canUploadReceipts = canClose;
  const canUploadDispatch = roles.includes("Admin") || roles.includes("Sales") || warehouseAccess;
  const receiptQueue = views.includes("Receipts") ? "Receipts" : undefined;
  const dispatchQueue = views.includes("WarehouseDispatch") ? "WarehouseDispatch" : undefined;
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<"Receipts" | "Dispatch">("Receipts");
  const [task, setTask] = useState<"close" | "upload" | null>(null);
  const home = useMemo(() => ({ label: "Home", onHome: () => setOpen(false) }), []);
  if (!canUseBulkProcess(user) || (!canUploadReceipts && !canUploadDispatch && !receiptQueue && !dispatchQueue)) return null;

  const isReceipt = side === "Receipts";
  const canUpload = isReceipt ? canUploadReceipts : canUploadDispatch;
  const queue = isReceipt ? receiptQueue : dispatchQueue;
  const today = indiaDateKey();
  const start = new Date(`${today}T12:00:00+05:30`);
  start.setUTCDate(start.getUTCDate() - 6);
  const close = () => { setOpen(false); setTask(null); };

  return <>
    <div className="payment-card-actions">
      <button className="primary-button" type="button" onClick={() => {
        setSide(canUploadReceipts || receiptQueue ? "Receipts" : "Dispatch");
        setOpen(true);
      }}>Bulk Process</button>
    </div>
    <WorkPageHome.Provider value={home}>
      <WorkPage open={open} title="Bulk Process" reference="Receipts and Dispatch" onBack={close}>
        <div className="module-stack">
          <div className="summary-switch-bar" aria-label="Bulk process section">
            {(["Receipts", "Dispatch"] as const).map(section => <button key={section} type="button"
              className={section === side ? "tab-button active" : "tab-button"}
              aria-pressed={section === side} onClick={() => { setSide(section); setTask(null); }}>{section}</button>)}
          </div>
          <div className="payment-card-actions">
            {isReceipt && canClose && <button type="button" className={task === "close" ? "primary-button" : "ghost-button"}
              aria-pressed={task === "close"} onClick={() => setTask("close")}>Quick PO close</button>}
            {canUpload && <button type="button" className={task === "upload" ? "primary-button" : "ghost-button"}
              aria-pressed={task === "upload"} onClick={() => setTask("upload")}>{isReceipt ? "Bulk PO uploads" : "Bulk SO uploads"}</button>}
            {queue && <button type="button" className="ghost-button" onClick={() => { close(); onOpen(queue); }}>Open {side} queue</button>}
          </div>
          {!canUpload && !queue && <p className="empty-card">No {side.toLowerCase()} actions are available for your role.</p>}
          {isReceipt && canClose && task === "close" && <BulkClosePurchaseOrders inline
            suppliers={snapshot.counterparties.filter(party => party.type === "Supplier")}
            token={token} fromDate={indiaDateKey(start)} toDate={today} onBack={close} onClosed={onChanged} />}
          {canUpload && task === "upload" && <OrderDocumentUpload inline key={side} side={isReceipt ? "PO" : "SO"} token={token} onBack={close} />}
        </div>
      </WorkPage>
    </WorkPageHome.Provider>
  </>;
}
