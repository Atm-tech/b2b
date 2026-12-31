import { createHash } from "node:crypto";
import type { RequestHandler } from "express";

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("base64url");
type Manifest = { scope: string; rows: Map<string,string[]>; count: number; expires: number };
const cache = new Map<string,Manifest>();
let entries = 0;

// Only hashes are retained. Each request still runs the normal permission-filtered query.
export function snapshotReply(snapshot: object, scope: string, previous?: string) {
  const now = Date.now();
  const owner = digest(scope);
  const prior = previous ? cache.get(previous) : undefined;
  const base = prior && prior.scope === owner && prior.expires > now ? prior : undefined;
  const rows = new Map<string,string[]>();
  const fields: Record<string,unknown> = {};
  const changes: Record<string,{length:number; items:[number,unknown][]}> = {};
  let count = 0;
  for (const [key,value] of Object.entries(snapshot)) {
    if (!Array.isArray(value)) {
      fields[key] = value;
      continue;
    }
    const hashes = Array.from(value, item => digest(item ?? null));
    rows.set(key,hashes);
    count += hashes.length;
    const old = base?.rows.get(key);
    if (!old) fields[key] = value;
    else {
      const items: [number,unknown][] = [];
      hashes.forEach((hash,i) => { if (hash !== old[i]) items.push([i,value[i]]); });
      changes[key] = {length:value.length,items};
    }
  }
  const version = digest([owner,Array.from(rows)]);
  const existing = cache.get(version);
  if (existing) existing.expires = now + 600000;
  else if (count <= 80000) {
    while (cache.size >= 128 || entries + count > 80000) {
      const oldest = cache.keys().next().value!;
      entries -= cache.get(oldest)!.count;
      cache.delete(oldest);
    }
    cache.set(version,{scope:owner,rows,count,expires:now+600000});
    entries += count;
  }
  return base ? {version,changes,fields} : {version,full:snapshot};
}

// Installed before compression to count outgoing body bytes after encoding.
const totals = new Map<string,{requests:number;bytes:number}>();
export const measureTraffic: RequestHandler = (req,res,next) => {
  let bytes = 0;
  for (const method of ["write","end"] as const) {
    const original = res[method];
    Object.assign(res,{[method]: function(this: typeof res, ...args: any[]) {
      const chunk = args[0];
      if (typeof chunk === "string") bytes += Buffer.byteLength(chunk,typeof args[1] === "string" ? args[1] as BufferEncoding : undefined);
      else if (ArrayBuffer.isView(chunk)) bytes += chunk.byteLength;
      return Reflect.apply(original,this,args);
    }});
  }
  res.once("finish",()=>{
    const route = typeof req.route?.path === "string" ? req.route.path : "unmatched";
    const key = req.method+" "+route;
    const total = totals.get(key) ?? {requests:0,bytes:0};
    total.requests++;
    if (req.method !== "HEAD" && ![204,304].includes(res.statusCode)) total.bytes += bytes;
    totals.set(key,total);
  });
  next();
};
export function flushTraffic() {
  if (totals.size) console.info(JSON.stringify({event:"response_bytes",top:[...totals].sort((a,b)=>b[1].bytes-a[1].bytes).slice(0,15)}));
  totals.clear();
}
