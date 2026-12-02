/** POS always uses a different logical PostgreSQL database from B2B. */
export function posConnectionUrl(posUrl=process.env.POS_DATABASE_URL,b2bUrl=process.env.DATABASE_URL){
  if(!posUrl?.trim()&&!b2bUrl)throw Error('Configure POS_DATABASE_URL or the B2B PostgreSQL server.');
  const target=new URL(posUrl?.trim()||b2bUrl!);
  if(!posUrl?.trim())target.pathname='/aapoorti_pos';
  if(!['postgres:','postgresql:'].includes(target.protocol))throw Error('POS requires PostgreSQL.');
  if(b2bUrl){const b2b=new URL(b2bUrl);if(target.hostname===b2b.hostname&&(target.port||'5432')===(b2b.port||'5432')&&target.pathname===b2b.pathname)throw Error('POS must use a separate database from B2B.');}
  return target.toString();
}
