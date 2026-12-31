export type RefreshReply<T> = {version:string;full:T} | {
  version:string;
  changes:Record<string,{length:number;items:[number,unknown][]}>;
  fields:Record<string,unknown>;
};

export function restoreSnapshot<T extends object>(reply:RefreshReply<T>, base?:string):T {
  if ("full" in reply) return reply.full;
  if (!base) throw new Error("Missing snapshot baseline");
  const prior = JSON.parse(base);
  const result = {...reply.fields};
  for (const [key,change] of Object.entries(reply.changes)) {
    const rows = prior[key];
    rows.length = change.length;
    for (const [index,value] of change.items) rows[index] = value;
    result[key] = rows;
  }
  return result as T;
}
