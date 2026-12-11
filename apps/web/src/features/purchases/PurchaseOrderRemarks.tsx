import { orderDeliveryNotes } from "../../app/shared";

export function PurchaseOrderRemarks({ lines }: { lines: { note?: string }[] }) {
  const remarks = orderDeliveryNotes(lines);
  if (!remarks) return null;
  return <div className="wide-field">
    <span className="small-label">PO remarks</span>
    <p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{remarks}</p>
  </div>;
}
