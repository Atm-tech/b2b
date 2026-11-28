import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const sources = ["genesisTrace.ts", "genesisPrint.ts"].map(file => readFileSync(new URL(`../src/features/genesis/${file}`, import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "")).join("\n");
const code = ts.transpileModule(sources, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { genesisQuantitySummary, printGenesisSummary, printGenesisDcos, genesisTimestamp } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const first = { number: "DCO/GB1", createdAt: "2026-11-27T18:30:00Z", createdBy: "Mr. Pathak", createdById: 101, createdByUsername: "pathak", destination: "Kolar", remarks: "<script>bad()</script>", totalQuantity: 2, totalAmount: 20, lines: [{ barcode: "00123", article: "Water & juice", quantity: 2, rsp: 10, amount: 20, hsn: null, uom: null }] };
const second = { ...first, number: "DCO/GB2", lines: [{ ...first.lines[0], quantity: 3, rsp: 12, amount: 36 }] };

test("quantity summary groups barcodes and sums persisted amounts across different rates", () => {
  assert.deepEqual(genesisQuantitySummary([first,second]), [{barcode:"00123",article:"Water & juice",quantity:5,amount:56}]);
  assert.deepEqual(genesisQuantitySummary([]), []);
  assert.equal(genesisTimestamp(first.createdAt), "28/11/2026, 00:00:00 IST");
});
test("print output retains IDs, times and quantities, and escapes imported text", () => {
  let html = "", printed = 0;
  const previous = globalThis.window;
  globalThis.window = { open: () => ({ document: { write: value => { html=value; }, close() {} }, focus() {}, print() { printed++; } }) };
  try {
    printGenesisDcos([first]);
    assert.ok(html.includes("pathak") && html.includes("00:00:00 IST") && html.includes("Kolar"));
    assert.ok(html.includes("&lt;script&gt;bad()&lt;/script&gt;"));
    assert.ok(!html.includes("<script>"));
    printGenesisSummary([first,second], "Today / Kolar");
    assert.ok(html.includes("Today / Kolar") && html.includes("Product quantity summary"));
    assert.ok(html.includes("00123") && html.includes("Water &amp; juice"));
    assert.equal(printed,2);
    assert.throws(()=>printGenesisDcos([]),/No DCOs/);
  } finally { globalThis.window=previous; }
});
