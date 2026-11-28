import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { parseGenesisDataset } from "../src/genesis-dataset.js";

const header = ["BARCODE", "ARTICLE", "MRP", "RSP", "CLOSING"];
function bytes(rows: unknown[][]) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Stock");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
test("keeps leading-zero barcodes and zero stock; never invents challan metadata", () => {
  const result = parseGenesisDataset(bytes([header, ["00123", "Water", 10, 9, 0]]), "stock.xlsx");
  assert.equal(result.namespace, "genesis-backup");
  assert.equal(result.items[0].barcode, "00123");
  assert.equal(result.items[0].closingQuantity, 0);
  assert.equal(result.items[0].hsn, null);
  assert.equal(result.items[0].uom, null);
  assert.equal(result.sourceStockPoint, "GP");
  assert.equal(result.items[0].sourceRow, 2);
});
test("rejects duplicates instead of merging stock or choosing an arbitrary price", () => {
  assert.throws(() => parseGenesisDataset(bytes([header, [123, "Water", 10, 9, 2], [123, "Water", 12, 11, 3]]), "stock.xlsx"), /duplicate barcode/);
});
test("rejects missing prices, negative stock, malformed barcodes and unexpected sheets", () => {
  for (const row of [[123, "Water", 10, null, 2], [123, "Water", 10, 9, -1], ["123\t456", "Water", 10, 9, 1], ["123.00","Water",10,9,1], [123,"Water",10,9,1.5]]) {
    assert.throws(() => parseGenesisDataset(bytes([header, row]), "stock.xlsx"), /rejected/);
  }
  assert.throws(() => parseGenesisDataset(bytes([["NAME", "STOCK"], ["Water", 2]]), "stock.xlsx"), /expected one each/);
});
test("preserves Genesis alphanumeric item codes", () => {
  const result = parseGenesisDataset(bytes([header, ["A108298", "SIVEYA 400GM", 50, 38, 1]]), "stock.xlsx");
  assert.equal(result.items[0].barcode, "A108298");
});
test("preserves numeric barcode leading zeros explicitly supplied through cell formatting", () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([header, [123, "Water", 10, 9, 2]]);
  sheet.A2.z = "000000";
  XLSX.utils.book_append_sheet(workbook, sheet, "Stock");
  const result = parseGenesisDataset(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }), "stock.xlsx");
  assert.equal(result.items[0].barcode, "000123");
});
test("rejects source formulas even with a cached numeric value", () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([header, [123, "Water", 10, 9, 2]]);
  sheet.E2 = { t: "n", v: 2, f: "1+1" };
  XLSX.utils.book_append_sheet(workbook, sheet, "Stock");
  assert.throws(() => parseGenesisDataset(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }), "stock.xlsx"), /not a formula/);
});
