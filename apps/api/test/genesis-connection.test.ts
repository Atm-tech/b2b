import test from "node:test";
import assert from "node:assert/strict";
import { genesisConnectionUrl } from "../src/genesis-connection.js";

test("missing Genesis URL selects a separate database on the same server", () => {
  const url = new URL(genesisConnectionUrl("", "postgresql://app:secret@db:5432/b2b?sslmode=require"));
  assert.equal(url.pathname, "/aapoorti_genesis");
  assert.equal(url.hostname, "db");
  assert.equal(url.searchParams.get("sslmode"), "require");
});
test("explicit separate database is retained and B2B database is rejected", () => {
  assert.equal(new URL(genesisConnectionUrl("postgresql://app@db/genesis", "postgresql://app@db/b2b")).pathname, "/genesis");
  assert.throws(() => genesisConnectionUrl("postgresql://other@db:5432/b2b", "postgresql://app@db/b2b"), /separate logical database/);
  assert.throws(() => genesisConnectionUrl("", ""), /Configure GENESIS_DATABASE_URL/);
});
