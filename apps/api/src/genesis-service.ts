// Independent namespace and pool: no B2B products, inventory, ledger or order writes.
import { Pool, type PoolClient } from "pg";
import { createHash, randomUUID } from "node:crypto";
import { genesisDestinations, type AppUser, type GenesisDataset, type GenesisDco, type GenesisDcoLine, type GenesisDraft, type GenesisDraftEvent, type GenesisStock } from "@aapoorti-b2b/domain";
import { parseGenesisDataset } from "./genesis-dataset.js";
import { genesisConnectionUrl } from "./genesis-connection.js";

type Actor = Pick<AppUser, "id" | "username" | "fullName">;
export type DcoInput = { datasetId: string; destination: string; remarks: string; requestKey: string; lines: { barcode: string; quantity: number }[]; draftId?: string; draftVersion?: number };
export type GenesisRange = { fromDate?: string; toDate?: string; market?: string };
export function validateGenesisRange(range: GenesisRange) {
  for (const value of [range.fromDate, range.toDate]) if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value)) throw Error("Choose a valid date range.");
  if (range.fromDate && range.toDate && range.fromDate > range.toDate) throw Error("From date cannot be after To date.");
  if (range.market && !genesisDestinations.includes(range.market as typeof genesisDestinations[number])) throw Error("Unknown market.");
  return range;
}
export function validateGenesisDco(input: DcoInput, allowEmpty = false) {
  if (!input || typeof input !== "object") throw Error("DCO details are required.");
  if (!genesisDestinations.includes(input.destination as typeof genesisDestinations[number])) throw Error("Choose one of the five markets.");
  if (typeof input.datasetId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.datasetId)) throw Error("Select the uploaded dataset.");
  if (typeof input.requestKey !== "string" || !/^[0-9a-f-]{36}$/i.test(input.requestKey)) throw Error("A valid save request key is required.");
  if (typeof input.remarks !== "string" || input.remarks.length > 2000) throw Error("Remarks must be at most 2,000 characters.");
  if (!Array.isArray(input.lines) || (!allowEmpty && !input.lines.length) || input.lines.length > 1000) throw Error("Add 1 to 1,000 items.");
  const seen = new Set<string>();
  for (const line of input.lines) {
    if (!line || typeof line.barcode !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_/-]{0,63}$/.test(line.barcode) || seen.has(line.barcode)) throw Error("Each barcode must be present once, without decimal points.");
    if (typeof line.quantity !== "number" || !Number.isSafeInteger(line.quantity) || line.quantity <= 0 || line.quantity > 1e9) throw Error("Quantity must be a positive whole number. Decimals are not allowed.");
    seen.add(line.barcode);
  }
  if (input.draftId && (!/^[0-9a-f-]{36}$/i.test(input.draftId) || !Number.isSafeInteger(input.draftVersion) || input.draftVersion! < 1)) throw Error("A valid draft revision is required.");
  return { datasetId: input.datasetId, destination: input.destination, requestKey: input.requestKey, remarks: input.remarks.trim(), lines: input.lines.map(line => ({ barcode: line.barcode, quantity: line.quantity })), ...(input.draftId ? { draftId: input.draftId, draftVersion: input.draftVersion } : {}) };
}

export function createGenesisService(connectionString = process.env.GENESIS_DATABASE_URL) {
  let pool: Pool | undefined;
  let ready: Promise<void> | undefined;
  function connection() {
    const resolved = genesisConnectionUrl(connectionString);
    return pool ??= new Pool({ connectionString: resolved, max: 3, ssl: /render\.com/i.test(resolved) || (process.env.GENESIS_PGSSLMODE || process.env.PGSSLMODE) === "require" ? { rejectUnauthorized: false } : undefined });
  }
  async function initialize() {
    await connection().query(`
      CREATE SCHEMA IF NOT EXISTS genesis_backup;
      CREATE TABLE IF NOT EXISTS genesis_backup.datasets (
        id UUID PRIMARY KEY, sha256 TEXT NOT NULL UNIQUE, source_file TEXT NOT NULL,
        imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), imported_by TEXT NOT NULL,
        payload JSONB NOT NULL, source_bytes BYTEA NOT NULL
      );
      CREATE TABLE IF NOT EXISTS genesis_backup.state (
        singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK(singleton), active_dataset UUID REFERENCES genesis_backup.datasets(id)
      );
      INSERT INTO genesis_backup.state(singleton) VALUES(TRUE) ON CONFLICT DO NOTHING;
      CREATE SEQUENCE IF NOT EXISTS genesis_backup.dco_number;
      CREATE TABLE IF NOT EXISTS genesis_backup.dcos (
        id UUID PRIMARY KEY, number TEXT NOT NULL UNIQUE, request_key UUID NOT NULL UNIQUE,
        request_hash TEXT NOT NULL, created_by_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        dataset_id UUID NOT NULL REFERENCES genesis_backup.datasets(id), payload JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS genesis_dcos_creator_time ON genesis_backup.dcos(created_by_id,created_at DESC);
      CREATE TABLE IF NOT EXISTS genesis_backup.drafts (
        id UUID PRIMARY KEY, dataset_id UUID NOT NULL REFERENCES genesis_backup.datasets(id),
        created_by_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), payload JSONB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS genesis_backup.draft_events (
        id UUID PRIMARY KEY, draft_id UUID NOT NULL REFERENCES genesis_backup.drafts(id),
        at TIMESTAMPTZ NOT NULL DEFAULT NOW(), payload JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS genesis_drafts_owner ON genesis_backup.drafts(created_by_id,updated_at DESC);
      CREATE INDEX IF NOT EXISTS genesis_draft_events_order ON genesis_backup.draft_events(draft_id,at);
      CREATE TABLE IF NOT EXISTS genesis_backup.stock_balances (
        dataset_id UUID NOT NULL REFERENCES genesis_backup.datasets(id), barcode TEXT NOT NULL,
        opening_quantity NUMERIC(18,3) NOT NULL CHECK(opening_quantity>=0),
        dispatched_quantity NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK(dispatched_quantity>=0),
        PRIMARY KEY(dataset_id,barcode)
      );
      CREATE TABLE IF NOT EXISTS genesis_backup.stock_movements (
        dco_id UUID NOT NULL REFERENCES genesis_backup.dcos(id), dataset_id UUID NOT NULL REFERENCES genesis_backup.datasets(id),
        barcode TEXT NOT NULL, quantity NUMERIC(18,3) NOT NULL CHECK(quantity>0),
        available_before NUMERIC(18,3) NOT NULL, available_after NUMERIC(18,3) NOT NULL CHECK(available_after>=0),
        actor_id BIGINT NOT NULL, actor_username TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY(dco_id,barcode)
      );
      -- Preserve historical DCOs and count their dispatches once. Re-running this
      -- migration or uploading identical bytes must never replenish stock.
      INSERT INTO genesis_backup.stock_balances(dataset_id,barcode,opening_quantity,dispatched_quantity)
      SELECT d.id,item->>'barcode',(item->>'closingQuantity')::numeric,
        COALESCE((SELECT SUM((line->>'quantity')::numeric) FROM genesis_backup.dcos c,
          jsonb_array_elements(c.payload->'lines') line
          WHERE COALESCE((c.payload->>'stockDatasetId')::uuid,c.dataset_id)=d.id AND line->>'barcode'=item->>'barcode'),0)
      FROM genesis_backup.datasets d,jsonb_array_elements(d.payload->'items') item
      ON CONFLICT(dataset_id,barcode) DO NOTHING;
    `);
  }
  async function db() {
    if (!ready) ready = initialize().catch(error => { ready = undefined; throw error; });
    await ready;
    return connection();
  }
  async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
    const client = await (await db()).connect();
    try { await client.query("BEGIN"); const result = await fn(client); await client.query("COMMIT"); return result; }
    catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  async function stock(client?: PoolClient): Promise<GenesisStock> {
    const query = client || await db();
    const result = await query.query(`SELECT s.active_dataset,b.barcode,
      GREATEST(0,b.opening_quantity-b.dispatched_quantity) AS available,b.dispatched_quantity
      FROM genesis_backup.state s LEFT JOIN genesis_backup.stock_balances b ON b.dataset_id=s.active_dataset WHERE s.singleton=TRUE`);
    const items = result.rows.filter(row=>row.barcode).map(row=>({barcode:row.barcode as string,availableQuantity:Number(row.available),dispatchedQuantity:Number(row.dispatched_quantity)}));
    return {datasetId:result.rows[0]?.active_dataset || null,items,totalAvailableQuantity:Math.round(items.reduce((sum,item)=>sum+item.availableQuantity,0)*1000)/1000};
  }
  async function decorateDataset(dataset: GenesisDataset): Promise<GenesisDataset> {
    const current = await stock();
    const byBarcode = new Map(current.items.map(item=>[item.barcode,item]));
    return {...dataset,stockDatasetId:current.datasetId || undefined,totalAvailableQuantity:current.totalAvailableQuantity,
      items:dataset.items.map(item=>({...item,availableQuantity:byBarcode.get(item.barcode)?.availableQuantity || 0,dispatchedQuantity:byBarcode.get(item.barcode)?.dispatchedQuantity || 0})).sort((a,b)=>a.article.localeCompare(b.article,"en",{sensitivity:"base",numeric:true}))};
  }
  async function assertStock(client: PoolClient, lines: DcoInput["lines"]) {
    const current = await stock(client);
    for(const line of lines){
      const available=current.items.find(item=>item.barcode===line.barcode)?.availableQuantity || 0;
      if(Math.round(line.quantity*1000)>Math.round(available*1000)) throw Error(`Insufficient GP stock for ${line.barcode}: available ${available}, requested ${line.quantity}. Reduce quantity or refresh stock.`);
    }
    return current;
  }
  async function activeDataset(): Promise<GenesisDataset | null> {
    const result = await (await db()).query("SELECT d.payload FROM genesis_backup.state s JOIN genesis_backup.datasets d ON d.id=s.active_dataset WHERE s.singleton=TRUE");
    return result.rows[0]?.payload ? decorateDataset(result.rows[0].payload) : null;
  }
  async function importDataset(bytes: Buffer, filename: string, actor: Actor) {
    const parsed = parseGenesisDataset(bytes, filename);
    return transaction(async client => {
      await client.query("SELECT singleton FROM genesis_backup.state WHERE singleton=TRUE FOR UPDATE");
      const existing = await client.query("SELECT id,payload FROM genesis_backup.datasets WHERE sha256=$1", [parsed.sha256]);
      let id = existing.rows[0]?.id;
      if (!id) {
        id = randomUUID();
        const payload: GenesisDataset = { ...parsed, id, importedBy: actor.fullName, importedById: actor.id, importedByUsername: actor.username };
        await client.query("INSERT INTO genesis_backup.datasets(id,sha256,source_file,imported_by,payload,source_bytes) VALUES($1,$2,$3,$4,$5::jsonb,$6)", [id, parsed.sha256, filename, actor.fullName, JSON.stringify(payload), bytes]);
        await client.query(`INSERT INTO genesis_backup.stock_balances(dataset_id,barcode,opening_quantity)
          SELECT $1,item->>'barcode',(item->>'closingQuantity')::numeric FROM jsonb_array_elements($2::jsonb) item`,[id,JSON.stringify(parsed.items)]);
      }
      await client.query("UPDATE genesis_backup.state SET active_dataset=$1 WHERE singleton=TRUE", [id]);
      return { id, itemCount: parsed.itemCount, totalClosingQuantity: parsed.totalClosingQuantity, duplicate: Boolean(existing.rowCount) };
    });
  }
  async function list(actor: Actor, admin: boolean, rawRange: GenesisRange = {}) {
    const range = validateGenesisRange(rawRange);
    return (await (await db()).query(`SELECT payload FROM genesis_backup.dcos WHERE ($1::boolean OR created_by_id=$2)
      AND ($3::date IS NULL OR created_at >= ($3::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
      AND ($4::date IS NULL OR created_at < (($4::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
      AND ($5::text IS NULL OR payload->>'destination'=$5) ORDER BY created_at DESC`, [admin, actor.id, range.fromDate || null, range.toDate || null, range.market || null])).rows.map(row => row.payload as GenesisDco);
  }
  async function draftEvent(client: PoolClient, action: string, actor: Actor, before: GenesisDraft | null, after: GenesisDraft) {
    const event: GenesisDraftEvent = { id: randomUUID(), action, actor: actor.fullName, actorUsername: actor.username, actorId: actor.id, at: after.updatedAt, before, after };
    await client.query("INSERT INTO genesis_backup.draft_events(id,draft_id,at,payload) VALUES($1,$2,$3,$4::jsonb)", [event.id, after.id, event.at, JSON.stringify(event)]);
  }
  async function startDraft(input: { id: string; datasetId: string; destination: string }, actor: Actor): Promise<GenesisDraft> {
    if (!input || !/^[0-9a-f-]{36}$/i.test(input.id) || !/^[0-9a-f-]{36}$/i.test(input.datasetId) || !genesisDestinations.includes(input.destination as typeof genesisDestinations[number])) throw Error("Select a market and dataset to start the DCO.");
    return transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`genesis-draft:${input.id}`]);
      const existing = (await client.query("SELECT payload FROM genesis_backup.drafts WHERE id=$1", [input.id])).rows[0]?.payload as GenesisDraft | undefined;
      if (existing) { if (existing.createdById !== actor.id || existing.datasetId !== input.datasetId || existing.destination !== input.destination) throw Error("This draft reference is already in use."); return existing; }
      const active = (await client.query("SELECT active_dataset FROM genesis_backup.state WHERE singleton=TRUE FOR SHARE")).rows[0]?.active_dataset;
      if (active !== input.datasetId) throw Error("Dataset changed. Refresh before starting a new DCO.");
      const at = (await client.query("SELECT clock_timestamp() AS at")).rows[0].at.toISOString();
      const draft: GenesisDraft = { ...input, status: "In Progress", lines: [], remarks: "", version: 1, createdAt: at, updatedAt: at, createdBy: actor.fullName, createdById: actor.id, createdByUsername: actor.username };
      await client.query("INSERT INTO genesis_backup.drafts(id,dataset_id,created_by_id,created_at,updated_at,payload) VALUES($1,$2,$3,$4,$4,$5::jsonb)", [draft.id, draft.datasetId, actor.id, at, JSON.stringify(draft)]);
      await draftEvent(client, "Started", actor, null, draft); return draft;
    });
  }
  async function listDrafts(actor: Actor, admin: boolean): Promise<GenesisDraft[]> {
    return (await (await db()).query("SELECT payload FROM genesis_backup.drafts WHERE ($1::boolean OR created_by_id=$2) AND payload->>'status'<>'Completed' ORDER BY updated_at DESC", [admin, actor.id])).rows.map(row => row.payload);
  }
  async function getDraft(id: string, actor: Actor, admin: boolean) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw Error("Invalid draft reference.");
    const draft = (await (await db()).query("SELECT payload FROM genesis_backup.drafts WHERE id=$1 AND ($2::boolean OR created_by_id=$3)", [id, admin, actor.id])).rows[0]?.payload as GenesisDraft | undefined;
    if (!draft) throw Error("Draft unavailable for this account.");
    const dataset = (await (await db()).query("SELECT payload FROM genesis_backup.datasets WHERE id=$1", [draft.datasetId])).rows[0].payload as GenesisDataset;
    return { draft, dataset: await decorateDataset(dataset) };
  }
  async function updateDraft(id: string, input: { version: number; lines: DcoInput["lines"]; remarks: string }, actor: Actor, action: "Updated" | "Held" | "Resumed" = "Updated"): Promise<GenesisDraft> {
    if (!/^[0-9a-f-]{36}$/i.test(id) || !input || !Number.isSafeInteger(input.version)) throw Error("Invalid draft revision.");
    return transaction(async client => {
      const before = (await client.query("SELECT payload FROM genesis_backup.drafts WHERE id=$1 AND created_by_id=$2 FOR UPDATE", [id, actor.id])).rows[0]?.payload as GenesisDraft | undefined;
      if (!before || before.status === "Completed") throw Error("This draft is unavailable or already completed.");
      let lines = before.lines, remarks = before.remarks;
      if (action === "Updated") {
        if (before.status !== "In Progress") throw Error("Resume this held DCO before editing it.");
        const validated = validateGenesisDco({ datasetId: before.datasetId, destination: before.destination, requestKey: id, lines: input.lines, remarks: input.remarks }, true);
        lines = validated.lines; remarks = validated.remarks;
        const dataset = (await client.query("SELECT payload FROM genesis_backup.datasets WHERE id=$1", [before.datasetId])).rows[0].payload as GenesisDataset;
        for (const line of lines) if (!dataset.items.some(item => item.barcode === line.barcode)) throw Error(`Barcode ${line.barcode} is not in this draft's dataset.`);
        await assertStock(client,lines);
      }
      const status = action === "Held" ? "On Hold" : "In Progress";
      const unchanged = before.status === status && before.remarks === remarks && JSON.stringify(before.lines) === JSON.stringify(lines);
      if (before.version !== input.version && !unchanged) throw Error("Draft changed in another session. Reopen it before continuing.");
      if (unchanged) return before;
      const after: GenesisDraft = { ...before, lines, remarks, status, version: before.version + 1, updatedAt: (await client.query("SELECT clock_timestamp() AS at")).rows[0].at.toISOString() };
      await client.query("UPDATE genesis_backup.drafts SET payload=$2::jsonb,updated_at=$3 WHERE id=$1", [id, JSON.stringify(after), after.updatedAt]);
      await draftEvent(client, action, actor, before, after); return after;
    });
  }
  async function draftHistory(id: string, actor: Actor, admin: boolean): Promise<GenesisDraftEvent[]> {
    await getDraft(id, actor, admin);
    return (await (await db()).query("SELECT payload FROM genesis_backup.draft_events WHERE draft_id=$1 ORDER BY at,id", [id])).rows.map(row => row.payload);
  }
  async function get(id: string, actor: Actor, admin: boolean): Promise<GenesisDco> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw Error("Invalid DCO reference.");
    const result = await (await db()).query("SELECT payload FROM genesis_backup.dcos WHERE id=$1 AND ($2::boolean OR created_by_id=$3)", [id, admin, actor.id]);
    if (!result.rows[0]) throw Error("DCO unavailable for this account.");
    return result.rows[0].payload;
  }
  async function getMany(ids: unknown, actor: Actor, admin: boolean): Promise<GenesisDco[]> {
    if(!Array.isArray(ids)||!ids.length||ids.length>1000||ids.some(id=>typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id))||new Set(ids).size!==ids.length) throw Error("Select 1 to 1,000 unique DCOs.");
    const rows=(await(await db()).query("SELECT payload FROM genesis_backup.dcos WHERE id=ANY($1::uuid[]) AND ($2::boolean OR created_by_id=$3) ORDER BY created_at,number",[ids,admin,actor.id])).rows;
    if(rows.length!==ids.length)throw Error("One or more selected DCOs are unavailable for this account.");
    return rows.map(row=>row.payload);
  }
  async function save(raw: DcoInput, actor: Actor): Promise<GenesisDco> {
    const input = validateGenesisDco(raw);
    const hash = createHash("sha256").update(JSON.stringify({ actor: actor.id, ...input })).digest("hex");
    return transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`genesis-dco:${input.requestKey}`]);
      const previous = await client.query("SELECT request_hash,payload FROM genesis_backup.dcos WHERE request_key=$1", [input.requestKey]);
      if (previous.rows[0]) {
        if (previous.rows[0].request_hash !== hash) throw Error("This save key was already used for different DCO details.");
        return previous.rows[0].payload;
      }
      let draft: GenesisDraft | undefined;
      if (input.draftId) {
        draft = (await client.query("SELECT payload FROM genesis_backup.drafts WHERE id=$1 AND created_by_id=$2 FOR UPDATE", [input.draftId, actor.id])).rows[0]?.payload;
        if (!draft || draft.status !== "In Progress" || draft.version !== input.draftVersion) throw Error("Draft changed, is on hold, or is already completed. Reopen it before creating the DCO.");
        if (draft.datasetId !== input.datasetId || draft.destination !== input.destination || draft.remarks !== input.remarks || JSON.stringify(draft.lines) !== JSON.stringify(input.lines)) throw Error("Save the latest draft details before creating the DCO.");
      }
      const source = draft
        ? await client.query("SELECT id,payload FROM genesis_backup.datasets WHERE id=$1", [draft.datasetId])
        : await client.query("SELECT d.id,d.payload FROM genesis_backup.state s JOIN genesis_backup.datasets d ON d.id=s.active_dataset WHERE s.singleton=TRUE FOR SHARE OF s");
      if (source.rows[0]?.id !== input.datasetId) throw Error("The active dataset changed. Reload items before saving.");
      const dataset: GenesisDataset = source.rows[0].payload;
      for(const line of input.lines) if(!dataset.items.some(item=>item.barcode===line.barcode)) throw Error(`Barcode ${line.barcode} is not in this dataset.`);
      // Lock the active stock snapshot against uploads, then lock item rows in a
      // stable order. Every operator shares this same pool, including old drafts.
      const stockDatasetId = (await client.query("SELECT active_dataset FROM genesis_backup.state WHERE singleton=TRUE FOR SHARE")).rows[0]?.active_dataset;
      if(!stockDatasetId) throw Error("No active GP stock dataset.");
      const balances = (await client.query(`SELECT barcode,opening_quantity-dispatched_quantity AS available
        FROM genesis_backup.stock_balances WHERE dataset_id=$1 AND barcode=ANY($2::text[]) ORDER BY barcode FOR UPDATE`,[stockDatasetId,input.lines.map(line=>line.barcode)])).rows;
      for(const line of input.lines){
        const available=Number(balances.find(row=>row.barcode===line.barcode)?.available || 0);
        if(Math.round(line.quantity*1000)>Math.round(available*1000)) throw Error(`Insufficient GP stock for ${line.barcode}: available ${Math.max(0,available)}, requested ${line.quantity}. Reduce quantity or refresh stock.`);
      }
      const lines: GenesisDcoLine[] = input.lines.map(line => {
        const item = dataset.items.find(item => item.barcode === line.barcode);
        if (!item) throw Error(`Barcode ${line.barcode} is not in this dataset.`);
        const amount = Math.round((item.rsp * line.quantity + Number.EPSILON) * 100) / 100;
        if (!Number.isFinite(amount) || amount > 1e12) throw Error("Line amount is too large.");
        return { ...item, quantity: line.quantity, amount };
      }).sort((a,b)=>a.article.localeCompare(b.article,"en",{sensitivity:"base",numeric:true}));
      const stamp = (await client.query("SELECT nextval('genesis_backup.dco_number') AS value, clock_timestamp() AS created_at")).rows[0];
      const serial = stamp.value;
      const at = new Date(stamp.created_at);
      const date = new Date(at.getTime() + 330 * 60_000);
      const year = date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
      const dco: GenesisDco = {
        id: randomUUID(), number: `DCO/GB${String(serial).padStart(8, "0")}/${String(year).slice(-2)}-${String(year + 1).slice(-2)}`,
        source: "GP", destination: input.destination, createdAt: at.toISOString(), createdBy: actor.fullName, createdById: actor.id, createdByUsername: actor.username,
        datasetId: dataset.id, stockDatasetId, ...(draft ? { draftId: draft.id } : {}), remarks: input.remarks, lines,
        totalQuantity: Math.round(lines.reduce((sum, line) => sum + line.quantity, 0) * 1000) / 1000,
        totalAmount: Math.round(lines.reduce((sum, line) => sum + line.amount, 0) * 100) / 100,
      };
      await client.query("INSERT INTO genesis_backup.dcos(id,number,request_key,request_hash,created_by_id,dataset_id,payload,created_at) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8)", [dco.id, dco.number, input.requestKey, hash, actor.id, dataset.id, JSON.stringify(dco), dco.createdAt]);
      for(const line of lines){
        const available=Number(balances.find(row=>row.barcode===line.barcode)!.available);
        await client.query("UPDATE genesis_backup.stock_balances SET dispatched_quantity=dispatched_quantity+$3 WHERE dataset_id=$1 AND barcode=$2",[stockDatasetId,line.barcode,line.quantity]);
        await client.query(`INSERT INTO genesis_backup.stock_movements(dco_id,dataset_id,barcode,quantity,available_before,available_after,actor_id,actor_username,created_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[dco.id,stockDatasetId,line.barcode,line.quantity,available,Math.round((available-line.quantity)*1000)/1000,actor.id,actor.username,dco.createdAt]);
      }
      if (draft) {
        const completed: GenesisDraft = { ...draft, status: "Completed", dcoId: dco.id, version: draft.version + 1, updatedAt: dco.createdAt };
        await client.query("UPDATE genesis_backup.drafts SET payload=$2::jsonb,updated_at=$3 WHERE id=$1", [draft.id, JSON.stringify(completed), completed.updatedAt]);
        await draftEvent(client, "DCO Created", actor, draft, completed);
      }
      return dco;
    });
  }
  async function exportArchive() {
    return transaction(async client => {
      // Capture source files, versions and documents from one consistent snapshot.
      await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const datasets = (await client.query("SELECT id,payload,encode(source_bytes,'base64') AS source_xlsx_base64 FROM genesis_backup.datasets ORDER BY imported_at")).rows;
      const dcos = (await client.query("SELECT id,number,request_key,request_hash,created_by_id,created_at,dataset_id,payload FROM genesis_backup.dcos ORDER BY created_at")).rows;
      const state = (await client.query("SELECT active_dataset FROM genesis_backup.state WHERE singleton=TRUE")).rows[0];
      const sequence = (await client.query("SELECT last_value,is_called FROM genesis_backup.dco_number")).rows[0];
      const drafts = (await client.query("SELECT * FROM genesis_backup.drafts ORDER BY created_at")).rows;
      const draftEvents = (await client.query("SELECT * FROM genesis_backup.draft_events ORDER BY at,id")).rows;
      const stockBalances = (await client.query("SELECT * FROM genesis_backup.stock_balances ORDER BY dataset_id,barcode")).rows;
      const stockMovements = (await client.query("SELECT * FROM genesis_backup.stock_movements ORDER BY created_at,dco_id,barcode")).rows;
      return { version: 3, namespace: "genesis-backup", exportedAt: new Date().toISOString(), source: "GP", state, sequence, datasets, dcos, drafts, draftEvents,stockBalances,stockMovements };
    });
  }
  return { activeDataset, importDataset, list, get, getMany, save, startDraft, listDrafts, getDraft, updateDraft, draftHistory, stock, exportArchive, close: async () => { await pool?.end(); } };
}
