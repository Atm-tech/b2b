import { useEffect, useRef } from "react";

export type StockAlert = { article: string; barcode: string; available: number; requested: number };

export function GenesisStockAlert({ item, onClose }: { item: StockAlert; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="genesis-export-dialog genesis-stock-alert" aria-labelledby="stock-alert-title" aria-describedby="stock-alert-description" onCancel={event => { event.preventDefault(); onClose(); }}>
    <h2 id="stock-alert-title">Not enough GP stock</h2>
    <p><strong>{item.article}</strong><br />Barcode: {item.barcode}</p>
    <div className="genesis-stock-alert-totals"><span>Available stock<strong>{item.available}</strong></span><span>Requested total<strong>{item.requested}</strong></span></div>
    <p id="stock-alert-description">This quantity cannot be added. Reduce the quantity to match available GP stock.</p>
    <button type="button" className="primary-button" autoFocus onClick={onClose}>OK, correct quantity</button>
  </dialog>;
}
