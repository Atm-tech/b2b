import type {PoolClient} from 'pg';
type Db=Pick<PoolClient,'query'>;
/** Publish only committed writes to the snapshot cache. Reads never evict it. */
export async function runCacheTrackedTransaction<T>(transaction:(run:(db:Db)=>Promise<T>)=>Promise<T>,run:(db:Db)=>Promise<T>,invalidate:(sql:string)=>void){
 const writes:string[]=[];
 const result=await transaction(db=>run({query:((...args:any[])=>{
  const text=typeof args[0]==='string'?args[0]:args[0]?.text;
  if(typeof text==='string'&&/\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE)\b/i.test(text))writes.push(text);
  return (db.query as any).apply(db,args);
 }) as Db['query']}));
 for(const sql of writes)invalidate(sql);
 return result;
}
