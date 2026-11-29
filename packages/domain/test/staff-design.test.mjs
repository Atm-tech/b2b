import test from "node:test";
import assert from "node:assert/strict";
import { createStaffDesignStore, createStaffDesignEntry, updateStaffDesignEntry, staffDesignSnapshot, addStaffDesignPurchaser } from "../dist/staff-design.js";

const draft = { party: "Local customer", product: "Sample product", quantity: 4, rate: 25, note: "Call first", businessDate: "2026-11-01" };
const savedAt = "2026-11-21T06:00:00.000Z";
const updatedAt = "2026-11-21T06:10:00.000Z";

test("roster has 13 staff, current sales identity is Amar master and purchaser assignments are pending", () => {
  const store = createStaffDesignStore();
  assert.equal(store.people.length, 13);
  assert.equal(store.accounts.length, 4);
  const master = staffDesignSnapshot(store, "sales-master");
  assert.equal(master.actor.name, "AMAR SINGH BORILE");
  assert.equal(master.actor.username, "sales");
  assert.equal(store.accounts.filter((account) => account.master).length, 1);
  assert.equal(store.accounts.some((account) => account.area === "Purchase"), false);
});

test("individual sales accounts see only their own entries; master sees all sales", () => {
  const store = createStaffDesignStore();
  createStaffDesignEntry(store, "sales-ashish-singh-gaur", draft, savedAt, "one");
  createStaffDesignEntry(store, "sales-gaurav-ojha", draft, savedAt, "two");
  assert.equal(staffDesignSnapshot(store, "sales-ashish-singh-gaur").entries.length, 1);
  assert.equal(staffDesignSnapshot(store, "sales-sachin-sahu").entries.length, 0);
  assert.equal(staffDesignSnapshot(store, "sales-master").entries.length, 2);
  assert.throws(() => updateStaffDesignEntry(store, "sales-gaurav-ojha", "one", draft, 1, updatedAt), /outside/);
});

test("server actor and actual save date cannot be replaced with supplied client stamps", () => {
  const store = createStaffDesignStore();
  const entry = createStaffDesignEntry(store, "sales-ashish-singh-gaur", { ...draft, ownerAccountId: "sales-master", createdBy: { name: "Fake" }, createdAt: "2000-01-01" }, savedAt, "one");
  assert.equal(entry.ownerAccountId, "sales-ashish-singh-gaur");
  assert.equal(entry.createdBy.name, "ASHISH SINGH GAUR");
  assert.equal(entry.createdAt, savedAt);
  assert.equal(entry.businessDate, "2026-11-01");
});

test("master edits preserve original owner and creator and append before/after audit", () => {
  const store = createStaffDesignStore();
  createStaffDesignEntry(store, "sales-ashish-singh-gaur", draft, savedAt, "one");
  const entry = updateStaffDesignEntry(store, "sales-master", "one", { ...draft, quantity: 6 }, 1, updatedAt);
  assert.equal(entry.ownerAccountId, "sales-ashish-singh-gaur");
  assert.equal(entry.createdBy.name, "ASHISH SINGH GAUR");
  assert.equal(entry.createdAt, savedAt);
  assert.equal(entry.updatedBy.name, "AMAR SINGH BORILE");
  assert.equal(entry.updatedAt, updatedAt);
  assert.equal(entry.history.length, 2);
  assert.equal(entry.history[1].before.quantity, 4);
  assert.equal(entry.history[1].after.quantity, 6);
});

test("stale revisions fail without replacing the latest changes", () => {
  const store = createStaffDesignStore();
  createStaffDesignEntry(store, "sales-master", draft, savedAt, "one");
  updateStaffDesignEntry(store, "sales-master", "one", { ...draft, quantity: 8 }, 1, updatedAt);
  assert.throws(() => updateStaffDesignEntry(store, "sales-master", "one", draft, 1, updatedAt), /another session/);
  assert.equal(store.entries[0].quantity, 8);
  assert.equal(store.entries[0].history.length, 2);
});

test("purchaser accounts are explicit and isolated from sales and from each other", () => {
  const store = createStaffDesignStore();
  assert.throws(() => addStaffDesignPurchaser(store, "sales-sachin-sahu", "kalpana-singh"), /master/);
  const first = addStaffDesignPurchaser(store, "sales-master", "kalpana-singh");
  const second = addStaffDesignPurchaser(store, "sales-master", "deepesh-pandey");
  createStaffDesignEntry(store, first.id, draft, savedAt, "po-one");
  assert.equal(staffDesignSnapshot(store, first.id).entries[0].reference, "PO-LOCAL-000001");
  assert.equal(staffDesignSnapshot(store, second.id).entries.length, 0);
  assert.equal(staffDesignSnapshot(store, "sales-master").entries.length, 0);
  assert.throws(() => addStaffDesignPurchaser(store, "sales-master", "kalpana-singh"), /already exists/);
});

test("validation rejects invalid amounts and impossible business dates before adding entries", () => {
  const store = createStaffDesignStore();
  for (const invalid of [{ quantity: 0 }, { rate: Infinity }, { party: " " }, { businessDate: "2026-02-31" }]) {
    assert.throws(() => createStaffDesignEntry(store, "sales-master", { ...draft, ...invalid }, savedAt, "one"));
  }
  assert.equal(store.entries.length, 0);
});

test("returned snapshots cannot mutate audit history or stored entries", () => {
  const store = createStaffDesignStore();
  createStaffDesignEntry(store, "sales-master", draft, savedAt, "one");
  const snapshot = staffDesignSnapshot(store, "sales-master");
  snapshot.entries[0].history[0].actor.name = "changed";
  snapshot.entries[0].quantity = 999;
  assert.equal(store.entries[0].quantity, 4);
  assert.equal(store.entries[0].createdBy.name, "AMAR SINGH BORILE");
});
