import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { genesisConnectionUrl } from "./genesis-connection.js";
import { createGenesisService } from "./genesis-service.js";

// Owner-requested GP handover snapshot. Never seed a database containing live data.
export async function bootstrapGenesisSnapshot() {
  if (process.env.NODE_ENV !== "production" || !process.env.DATABASE_URL) return;
  const connectionString = genesisConnectionUrl();
  const ssl = /render\.com/i.test(connectionString) || (process.env.GENESIS_PGSSLMODE || process.env.PGSSLMODE) === "require" ? { rejectUnauthorized: false } : undefined;
  const service = createGenesisService(connectionString);
  const target = new Pool({ connectionString, ssl, max: 1, connectionTimeoutMillis: 10000 });
  const auth = new Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 1, connectionTimeoutMillis: 10000 });
  try {
    await service.stock(); // Initialize only the separate Genesis schema.
    const c = await target.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(48291017)");
      const existing = await c.query("SELECT 1 FROM genesis_backup.datasets LIMIT 1");
      if (existing.rowCount) { await c.query("COMMIT"); return; }
      const archive = JSON.parse(await readFile(fileURLToPath(new URL("../../../backups/genesis/gp-2026-11-28.json", import.meta.url)), "utf8"));
      if (archive.version !== 3 || archive.namespace !== "genesis-backup") throw Error("Invalid Genesis handover snapshot.");
      const users = (await auth.query("SELECT id,username FROM users WHERE username=ANY($1)", [["pathak", "sita", "maroof"]])).rows;
      const owners = new Map<string, number>(users.map(u => [u.username, Number(u.id)]));
      const ids = new Map<string, number>();
      for (const row of [...archive.dcos, ...archive.drafts]) {
        const id = owners.get(row.payload.createdByUsername);
        if (!id) throw Error("Create the Genesis operator accounts before restoring the handover.");
        ids.set(String(row.created_by_id), id);
      }
      function remap(value: any): any {
        if (!value || typeof value !== "object") return value;
        if (Array.isArray(value)) return value.map(remap);
        const result = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remap(v)]));
        if (owners.has(result.createdByUsername)) { result.legacyCreatedById = result.createdById; result.createdById = owners.get(result.createdByUsername); }
        if (owners.has(result.actorUsername)) { result.legacyActorId = result.actorId; result.actorId = owners.get(result.actorUsername); }
        return result;
      }
      async function insert(table: string, row: Record<string, unknown>) {
        const keys = Object.keys(row);
        // Table names and columns come exclusively from the fixed mappings below.
        await c.query(`INSERT INTO genesis_backup.${table} (${keys.join(",")}) VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")})`, Object.values(row));
      }
      for (const row of archive.datasets) { const p = row.payload; await insert("datasets", { id: row.id, sha256: p.sha256, source_file: p.sourceFile, imported_at: p.importedAt, imported_by: p.importedBy, payload: p, source_bytes: Buffer.from(row.source_xlsx_base64, "base64") }); }
      for (const r of archive.dcos) await insert("dcos", { id:r.id, number:r.number, request_key:r.request_key, request_hash:r.request_hash, created_by_id:ids.get(String(r.created_by_id)), created_at:r.created_at, dataset_id:r.dataset_id, payload:remap(r.payload) });
      for (const r of archive.drafts) await insert("drafts", { id:r.id, dataset_id:r.dataset_id, created_by_id:ids.get(String(r.created_by_id)), created_at:r.created_at, updated_at:r.updated_at, payload:remap(r.payload) });
      for (const r of archive.draftEvents) await insert("draft_events", { id:r.id, draft_id:r.draft_id, at:r.at, payload:remap(r.payload) });
      for (const r of archive.stockBalances) await insert("stock_balances", { dataset_id:r.dataset_id, barcode:r.barcode, opening_quantity:r.opening_quantity, dispatched_quantity:r.dispatched_quantity });
      for (const r of archive.stockMovements) await insert("stock_movements", { dco_id:r.dco_id, dataset_id:r.dataset_id, barcode:r.barcode, quantity:r.quantity, available_before:r.available_before, available_after:r.available_after, actor_id:owners.get(r.actor_username), actor_username:r.actor_username, created_at:r.created_at });
      await c.query("UPDATE genesis_backup.state SET active_dataset=$1 WHERE singleton=TRUE", [archive.state.active_dataset]);
      await c.query("SELECT setval('genesis_backup.dco_number',$1,$2)", [archive.sequence.last_value, archive.sequence.is_called]);
      await c.query("COMMIT");
      console.log("Genesis handover restored into its separate logical database.");
    } catch (error) { await c.query("ROLLBACK"); throw error; } finally { c.release(); }
  } finally { await Promise.all([service.close(), target.end(), auth.end()]); }
}
