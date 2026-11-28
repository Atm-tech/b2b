import type { GenesisDco } from "@aapoorti-b2b/domain";
import { genesisCreator, genesisTimestamp } from "./genesisTrace";
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
export function genesisQuantitySummary(dcos: GenesisDco[]) {
  const items = new Map<string, { barcode: string; article: string; quantity: number; amount: number }>();
  for (const dco of dcos) for (const line of dco.lines) {
    const item = items.get(line.barcode) || { barcode: line.barcode, article: line.article, quantity: 0, amount: 0 };
    item.quantity = Math.round((item.quantity + line.quantity) * 1000) / 1000;
    item.amount = Math.round((item.amount + line.amount) * 100) / 100; items.set(line.barcode, item);
  }
  return [...items.values()].sort((a, b) => a.article.localeCompare(b.article));
}
function print(html: string, title: string) {
  const popup = window.open("", "_blank", "width=1000,height=800");
  if (!popup) throw Error("Allow pop-ups to print this document.");
  popup.document.write(`<!doctype html><html><head><title>${esc(title)}</title><style>@page{size:A4;margin:13mm}body{font:12px Arial;color:#111}h1{font-size:20px}h2{font-size:16px}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:7px 5px;border-bottom:1px solid #ddd}th{background:#eee}thead{display:table-header-group}tr{break-inside:avoid}.signatures{display:flex;justify-content:space-between;margin-top:45px}.challan+.challan{break-before:page}.actions{padding:12px;background:#eef5f5}@media print{.actions{display:none}}</style></head><body><div class="actions"><button onclick="window.print()">Print</button></div>${html}</body></html>`);
  popup.document.close(); popup.focus(); popup.print();
}
export function printGenesisDcos(dcos: GenesisDco[]) {
  if (!dcos.length) throw Error("No DCOs in this date range.");
  print(dcos.map(dco => `<section class="challan"><h1>Aapoorti masala &amp; grah udhyog</h1><h2>Delivery - Adhoc / ${esc(dco.number)}</h2><p>Created: ${esc(genesisTimestamp(dco.createdAt))} | ${esc(genesisCreator(dco))}</p><p>Site Name: ${esc(dco.destination)} | Source Stock Point: GP | Type: Consignment</p><p>Site GSTIN: 23AAECA1547R1ZH</p><table><thead><tr><th>Barcode / Article</th><th>HSN</th><th>RSP</th><th>Qty.</th><th>UOM</th><th>Amount</th></tr></thead><tbody>${dco.lines.map(line => `<tr><td>${esc(line.barcode)}<br>${esc(line.article)}</td><td>${esc(line.hsn)}</td><td>${line.rsp.toFixed(2)}</td><td>${line.quantity}</td><td>${esc(line.uom)}</td><td>${line.amount.toFixed(2)}</td></tr>`).join("")}</tbody><tfoot><tr><th colspan="3">Total</th><th>${dco.totalQuantity}</th><th></th><th>${dco.totalAmount.toFixed(2)}</th></tr></tfoot></table><p>Remarks: ${esc(dco.remarks)}</p><div class="signatures"><span>Prepared By<br>${esc(genesisCreator(dco))}</span><span>Checked &amp; Passed By<br>For Aapoorti Shopping Mall Ltd</span></div></section>`).join(""), "Genesis Delivery Challans");
}
export function printGenesisSummary(dcos: GenesisDco[], label: string) {
  if (!dcos.length) throw Error("No DCOs in this date range.");
  const summary = genesisQuantitySummary(dcos);
  print(`<h1>GP Delivery Challan Register</h1><p>${esc(label)}</p><p>${dcos.length} DCOs | Total quantity: ${Math.round(dcos.reduce((n,d) => n+d.totalQuantity,0)*1000)/1000}</p><table><thead><tr><th>DCO No.</th><th>Created (IST)</th><th>Market</th><th>Login ID / Name</th><th>Qty.</th></tr></thead><tbody>${dcos.map(dco => `<tr><td>${esc(dco.number)}</td><td>${esc(genesisTimestamp(dco.createdAt))}</td><td>${esc(dco.destination)}</td><td>${esc(genesisCreator(dco))}</td><td>${dco.totalQuantity}</td></tr>`).join("")}</tbody></table><h2>Product quantity summary</h2><table><thead><tr><th>Barcode</th><th>Article</th><th>Total quantity</th><th>Amount</th></tr></thead><tbody>${summary.map(item => `<tr><td>${esc(item.barcode)}</td><td>${esc(item.article)}</td><td>${item.quantity}</td><td>${item.amount.toFixed(2)}</td></tr>`).join("")}</tbody></table>`, "Genesis DCO Quantity Summary");
}
