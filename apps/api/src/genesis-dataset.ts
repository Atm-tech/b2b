// Dataset intake only. Deliberately does not import db.ts or B2B stock services.
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";

export const genesisMarkets = ["New Market", "Kolar", "Awadhpuri", "Indrapuri", "Kohefiza"] as const;
export type GenesisItem = {
  barcode: string; article: string; mrp: number; rsp: number; closingQuantity: number;
  hsn: null; uom: null; sourceSheet: string; sourceRow: number;
};

export function parseGenesisDataset(bytes: Buffer, sourceFile: string) {
  const workbook = XLSX.read(bytes, { type: "buffer", cellFormula: true, cellNF: true });
  const headers = ["BARCODE", "ARTICLE", "MRP", "RSP", "CLOSING"];
  const items: GenesisItem[] = [];
  const seen = new Set<string>();
  const errors: string[] = [];
  let matchingSheets = 0;
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, blankrows: true });
    if (!rows.length || rows.every(row => row.every(value => value === null || value === ""))) continue;
    const header = rows[0].map(value => String(value ?? "").trim().toUpperCase());
    if (!headers.every(label => header.filter(value => value === label).length === 1)) {
      errors.push(`${name}: expected one each of ${headers.join(", ")}.`); continue;
    }
    matchingSheets++;
    for (let index = 1; index < rows.length; index++) {
      const row = rows[index];
      if (row.every(value => value === null || value === "")) continue;
      const where = `${name} row ${index + 1}`;
      const get = (key: string) => {
        const column = header.indexOf(key);
        const address = XLSX.utils.encode_cell({ r: index, c: column });
        if (sheet[address]?.f) throw Error(`${where}: ${key} must be a source value, not a formula.`);
        return row[column];
      };
      try {
        const rawBarcode = get("BARCODE");
        if (typeof rawBarcode === "number" && (!Number.isSafeInteger(rawBarcode) || rawBarcode < 0)) throw Error(`${where}: invalid numeric barcode.`);
        const barcodeCell = sheet[XLSX.utils.encode_cell({ r: index, c: header.indexOf("BARCODE") })];
        const barcode = typeof rawBarcode === "number" && /^0+$/.test(barcodeCell?.z || "")
          ? XLSX.utils.format_cell(barcodeCell).trim()
          : String(rawBarcode ?? "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_/-]{0,63}$/.test(barcode)) throw Error(`${where}: barcode must be a valid item identifier without decimal points.`);
        if (seen.has(barcode)) throw Error(`${where}: duplicate barcode ${barcode}; resolve it before import.`);
        const article = get("ARTICLE");
        if (typeof article !== "string" || !article.trim()) throw Error(`${where}: article is required.`);
        const numeric = (key: string) => {
          const value = get(key);
          if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "" || !Number.isFinite(Number(value)) || Number(value) < 0) throw Error(`${where}: ${key} must be a non-negative number.`);
          return Number(value);
        };
        const mrp = numeric("MRP"), rsp = numeric("RSP"), closingQuantity = numeric("CLOSING");
        if(!Number.isSafeInteger(closingQuantity))throw Error(`${where}: CLOSING must be a whole number.`);
        items.push({ barcode, article: article.trim(), mrp, rsp, closingQuantity, hsn: null, uom: null, sourceSheet: name, sourceRow: index + 1 });
        seen.add(barcode);
      } catch (error) { errors.push(error instanceof Error ? error.message : `${where}: invalid row.`); }
    }
  }
  if (!matchingSheets) errors.push("No dataset sheet found.");
  if (!items.length) errors.push("No product rows found.");
  if (errors.length) throw Error(`Genesis dataset rejected (${errors.length} issues):\n${errors.slice(0, 30).join("\n")}`);
  items.sort((a,b)=>a.article.localeCompare(b.article,"en",{sensitivity:"base",numeric:true}));
  return {
    version: 1, namespace: "genesis-backup", sourceFile, sha256: createHash("sha256").update(bytes).digest("hex"),
    importedAt: new Date().toISOString(), sourceStockPoint: "GP",
    markets: [...genesisMarkets], itemCount: items.length,
    totalClosingQuantity: items.reduce((sum, item) => sum + item.closingQuantity, 0),
    missingFields: ["HSN", "UOM"], items,
  };
}
