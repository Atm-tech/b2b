import type { GenesisDco } from "@aapoorti-b2b/domain";
import { genesisCreator, genesisTimestamp } from "./genesisTrace";

function words(value: number): string {
  const units = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  if (value < 20) return units[value];
  if (value < 100) return tens[Math.floor(value / 10)] + (value % 10 ? ` ${words(value % 10)}` : "");
  for (const [size, label] of [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const) {
    if (value >= size) return `${words(Math.floor(value / size))} ${label}${value % size ? ` ${words(value % size)}` : ""}`;
  }
  return "";
}
export async function genesisDcoPdf(dco: GenesisDco): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ format: "a4", unit: "mm" });
  const date = new Date(dco.createdAt).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }).replaceAll("/", "-");
  let page = 0;
  const left = 13, right = 197;
  const money = (value: number) => value.toFixed(2);
  function font(size = 9, bold = false) { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); }
  function start() {
    if (page) doc.addPage();
    page++; font(13, true); doc.text("Aapoorti masala & grah udhyog", left, 19);
    font(10, true); doc.text("Delivery - Adhoc", right, 19, { align: "right" });
    font(8); doc.text("Genesis Backup", left, 26);
    font(7); doc.text(`Created : ${genesisTimestamp(dco.createdAt)} | ${genesisCreator(dco)}`, left, 30);
    doc.setFillColor(222, 222, 222); doc.rect(left, 34, right - left, 7, "F");
    font(10, true); doc.text(`Challan No. : ${dco.number}`, left + 1, 39); doc.text(`Date : ${date}`, right - 1, 39, { align: "right" });
    font(); doc.text(`Site Name : ${dco.destination.toUpperCase()}`, left + 1, 49);
    doc.text("Site GSTIN : 23AAECA1547R1ZH", left + 1, 56);
    doc.text("Site GSTIN State : Madhya Pradesh 23", left + 1, 63);
    doc.text("Source Stock Point : GP", 112, 49);
    doc.text(`Destination : ${dco.destination}`, 112, 56);
    doc.text("Type : Consignment", 112, 63);
    doc.line(left, 44, right, 44); doc.line(108, 44, 108, 69);
    doc.setFillColor(222, 222, 222); doc.rect(left, 70, right - left, 7, "F");
    font(8, true);
    for (const [label, x] of [["Group/Item", 14], ["HSN", 105], ["RSP", 133], ["Qty.", 153], ["UOM", 163], ["Amount", 182]] as const) doc.text(label, x, 75);
    return 83;
  }
  function footer() {
    font(8); doc.line(left, 283, right, 283); doc.text(`Print Date : ${new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })}`, left, 288);
    doc.text(`Page No. : ${page}`, right, 288, { align: "right" });
  }
  let y = start();
  for (const line of dco.lines) {
    font(8);
    const title: string[] = doc.splitTextToSize(line.article, 86);
    const height = Math.max(12, title.length * 4 + 7);
    if (y + height > 248) { footer(); y = start(); }
    doc.text(line.barcode, left + 1, y); doc.text(title, left + 1, y + 4);
    doc.text(line.hsn || "", 105, y); doc.text(money(line.rsp), 143, y, { align: "right" });
    doc.text(String(line.quantity), 160, y, { align: "right" }); doc.text(line.uom || "", 163, y);
    doc.text(money(line.amount), right - 1, y, { align: "right" });
    y += height; doc.setDrawColor(210); doc.line(left, y - 3, right, y - 3); doc.setDrawColor(0);
  }
  const remarks: string[] = doc.splitTextToSize(`Remarks : ${dco.remarks}`, 181);
  const rupees = Math.floor(dco.totalAmount), paise = Math.round((dco.totalAmount - rupees) * 100);
  const amountWords: string[] = doc.splitTextToSize(`Amount In Words : Rs ${words(rupees)}${paise ? ` and ${words(paise)} Paise` : ""} Only`, 181);
  const closingHeight = 42 + remarks.length * 4 + amountWords.length * 4;
  if (y + closingHeight > 277) { footer(); y = start(); }
  doc.setFillColor(222, 222, 222); doc.rect(left, y - 1, right - left, 7, "F"); font(9, true);
  doc.text("Total :", left + 1, y + 4); doc.text(String(dco.totalQuantity), 160, y + 4, { align: "right" }); doc.text(money(dco.totalAmount), right - 1, y + 4, { align: "right" });
  y += 12; font(8, true); doc.text(amountWords, left, y); y += amountWords.length * 4 + 3;
  font(); doc.text(remarks, left, y); y += remarks.length * 4 + 12;
  doc.text("For Aapoorti Shopping Mall Ltd", right, y, { align: "right" }); y += 12;
  doc.line(left, y, left + 55, y); doc.line(right - 55, y, right, y); y += 5;
  doc.text("Prepared By", left + 27, y, { align: "center" }); doc.text("Checked & Passed By", right - 27, y, { align: "center" });
  doc.text(genesisCreator(dco), left + 27, y + 5, { align: "center" }); doc.text(date, left + 27, y + 10, { align: "center" });
  footer(); return doc.output("blob");
}
