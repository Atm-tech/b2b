// Creates a versioned local source archive. No database connections or stock writes.
import { readFile, mkdir, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseGenesisDataset } from "../apps/api/src/genesis-dataset.js";

async function main() {
const source = process.argv[2];
if (!source || path.extname(source).toLowerCase() !== ".xlsx") throw Error("Usage: npx tsx scripts/intake-genesis-dataset.ts <source.xlsx>");
const bytes = await readFile(source);
const dataset = parseGenesisDataset(bytes, path.basename(source));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.local/genesis-backup/datasets");
await mkdir(root, { recursive: true });
const temporary = path.join(root, `.intake-${randomUUID()}`);
await mkdir(temporary);
await writeFile(path.join(temporary, "source.xlsx"), bytes, { flag: "wx" });
await writeFile(path.join(temporary, "dataset.json"), JSON.stringify(dataset, null, 2), { flag: "wx" });
const destination = path.join(root, `${dataset.sha256}-${randomUUID()}`);
await rename(temporary, destination);
console.log(JSON.stringify({ directory: destination, sha256: dataset.sha256, itemCount: dataset.itemCount, totalClosingQuantity: dataset.totalClosingQuantity, missingFields: dataset.missingFields, databaseModified: false }, null, 2));
}
void main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
