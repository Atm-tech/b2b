/** Reuse the PostgreSQL server and credentials, never its B2B logical database. */
export function genesisConnectionUrl(genesisUrl = process.env.GENESIS_DATABASE_URL, b2bUrl = process.env.DATABASE_URL) {
  const source = genesisUrl?.trim();
  if (!source && !b2bUrl) throw Error("Configure GENESIS_DATABASE_URL for the separate Genesis database.");
  const target = new URL(source || b2bUrl!);
  if (!source) target.pathname = "/aapoorti_genesis";
  if (b2bUrl) {
    const b2b = new URL(b2bUrl);
    if (target.hostname === b2b.hostname && (target.port || "5432") === (b2b.port || "5432") && target.pathname === b2b.pathname) {
      throw Error("Genesis must use a separate logical database from B2B.");
    }
  }
  return target.toString();
}
