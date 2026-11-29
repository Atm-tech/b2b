// Dedicated loopback-only design service. Never imports db.ts or operational env.
import express from "express";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addStaffDesignPurchaser, createStaffDesignEntry, createStaffDesignStore, staffDesignActor, staffDesignSnapshot, updateStaffDesignEntry, type StaffDesignStore } from "@aapoorti-b2b/domain";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export function createStaffDesignApp(directory = path.join(root, ".local", "staff-design")) {
const file = path.join(directory, "workspace.json");
mkdirSync(directory, { recursive: true });
let store: StaffDesignStore = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : createStaffDesignStore();
if (store.version !== 1 || !Array.isArray(store.accounts) || !Array.isArray(store.entries)) throw new Error("Local design data has an unsupported format.");
const sessions = new Map<string, string>();
function save(next = store) { writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2)); renameSync(`${file}.tmp`, file); store = next; }
save();
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(localhost|127\.0\.0\.1):(5173|5174|4173)$/.test(origin)) { res.status(403).json({ message: "This preview accepts local development origins only." }); return; }
  const host = req.headers.host?.split(":")[0];
  if (host !== "localhost" && host !== "127.0.0.1") { res.status(403).json({ message: "Local preview only." }); return; }
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  if (req.method === "OPTIONS") { res.sendStatus(204); return; }
  next();
});
app.use(express.json({ limit: "128kb" }));
app.get("/health", (_req, res) => res.json({ localOnly: true, database: "isolated JSON workspace" }));
app.get("/accounts", (_req, res) => res.json({ accounts: store.accounts, people: store.people }));
// Identity switching is deliberate for role-design review. These are not live logins.
app.post("/preview-session", (req, res) => {
  try {
    staffDesignActor(store, req.body.accountId);
    const token = randomUUID(); sessions.set(token, req.body.accountId);
    res.json({ token, snapshot: staffDesignSnapshot(store, req.body.accountId) });
  } catch (error) { res.status(400).json({ message: error instanceof Error ? error.message : "Cannot select preview identity." }); }
});
app.use((req, res, next) => {
  const accountId = sessions.get(req.headers.authorization?.replace(/^Bearer /, "") || "");
  if (!accountId) { res.status(401).json({ message: "Choose a local preview identity again." }); return; }
  res.locals.accountId = accountId; next();
});
app.get("/workspace", (_req, res) => res.json(staffDesignSnapshot(store, res.locals.accountId)));
app.post("/purchaser-accounts", (req, res) => {
  try { const next = structuredClone(store); addStaffDesignPurchaser(next, res.locals.accountId, req.body.staffId); save(next); res.json(staffDesignSnapshot(store, res.locals.accountId)); }
  catch (error) { res.status(400).json({ message: error instanceof Error ? error.message : "Cannot plan purchaser account." }); }
});
app.post("/entries", (req, res) => {
  try { const next = structuredClone(store); createStaffDesignEntry(next, res.locals.accountId, req.body, new Date().toISOString(), randomUUID()); save(next); res.json(staffDesignSnapshot(store, res.locals.accountId)); }
  catch (error) { res.status(400).json({ message: error instanceof Error ? error.message : "Cannot create entry." }); }
});
app.patch("/entries/:id", (req, res) => {
  try { const next = structuredClone(store); updateStaffDesignEntry(next, res.locals.accountId, req.params.id, req.body, req.body.revision, new Date().toISOString()); save(next); res.json(staffDesignSnapshot(store, res.locals.accountId)); }
  catch (error) { res.status(400).json({ message: error instanceof Error ? error.message : "Cannot update entry." }); }
});
return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createStaffDesignApp().listen(8091, "127.0.0.1", () => console.log("Local staff design API: http://127.0.0.1:8091 - no operational database connected."));
}
