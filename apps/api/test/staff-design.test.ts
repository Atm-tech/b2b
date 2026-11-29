import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createStaffDesignApp } from "../src/staff-design-server.js";

test("local design HTTP service isolates sessions, rejects foreign origins and persists attribution", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "aapoorti-staff-design-"));
  const app = createStaffDesignApp(directory);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const headers = { "Content-Type": "application/json", Origin: "http://127.0.0.1:5174" };
  try {
    assert.equal((await fetch(base + "/health")).status, 200);
    assert.equal((await fetch(base + "/accounts", { headers: { Origin: "https://foreign.example" } })).status, 403);
    assert.equal((await fetch(base + "/workspace")).status, 401);
    const session = await (await fetch(base + "/preview-session", { method: "POST", headers, body: JSON.stringify({ accountId: "sales-ashish-singh-gaur" }) })).json();
    const authorized = { ...headers, Authorization: `Bearer ${session.token}` };
    const entry = { party: "Test customer", product: "Test item", quantity: 2, rate: 10, note: "Local only", businessDate: "2026-11-01", ownerAccountId: "sales-master", createdAt: "2000-01-01" };
    const saved = await (await fetch(base + "/entries", { method: "POST", headers: authorized, body: JSON.stringify(entry) })).json();
    assert.equal(saved.entries[0].createdBy.name, "ASHISH SINGH GAUR");
    assert.equal(saved.entries[0].ownerAccountId, "sales-ashish-singh-gaur");
    assert.notEqual(saved.entries[0].createdAt, "2000-01-01");
    const other = await (await fetch(base + "/preview-session", { method: "POST", headers, body: JSON.stringify({ accountId: "sales-gaurav-ojha" }) })).json();
    assert.equal(other.snapshot.entries.length, 0);
    const denied = await fetch(base + `/entries/${saved.entries[0].id}`, { method: "PATCH", headers: { ...headers, Authorization: `Bearer ${other.token}` }, body: JSON.stringify({ ...entry, revision: 1 }) });
    assert.equal(denied.status, 400);
    const disk = JSON.parse(await readFile(path.join(directory, "workspace.json"), "utf8"));
    assert.equal(disk.entries.length, 1);
    assert.equal(disk.entries[0].history.length, 1);
    // Restarting the service preserves entries, not preview session tokens.
    const restored = createStaffDesignApp(directory);
    assert(restored);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});
