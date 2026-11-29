import type {PoolClient} from 'pg';
type Db=Pick<PoolClient,'query'>;
/** Publish only committed writes to the snapshot cache. Reads never evict it. */
export async function runCacheTrackedTransaction<T,C extends Db=Db>(transaction:(run:(db:C)=>Promise<T>)=>Promise<T>,run:(db:C)=>Promise<T>,invalidate:(sql:string)=>void){
 const writes:string[]=[];
 const result=await transaction(db=>run(new Proxy(db,{get(target,key){
  if(key!=='query'){const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}
  return (...args:any[])=>{
  const text=typeof args[0]==='string'?args[0]:args[0]?.text;
  if(typeof text==='string'&&/\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE)\b/i.test(text))writes.push(text);
  return (db.query as any).apply(db,args);
 };}})));
 for(const sql of writes)invalidate(sql);
 return result;
}
