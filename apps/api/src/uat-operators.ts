import type {PoolClient} from 'pg';
import type {AppUser} from '@aapoorti-b2b/domain';
import {isUatAdmin,uatEnabled} from './uat.js';
type Db=Pick<PoolClient,'query'>;
export const uatOperators=[['uat.pur','Purchaser','uat.purchase'],['uat.wh','Warehouse Manager','uat.warehouse'],['uat.dm','Delivery Manager','uat.delivery-manager'],['uat.del','Out Delivery','uat.delivery'],['uat.acc','Accounts','uat.accounts']] as const;
export async function prepareUatOperators(db:Db,user:AppUser){
 if(!isUatAdmin(user)||!uatEnabled())throw Error('Only local Admin can prepare test logins with WhatsApp sending disabled.');
 await db.query("SELECT pg_advisory_xact_lock(hashtextextended('uat-create',0))");
 const rename:Record<string,string>={},credentials:{username:string;password:string;role:string}[]=[];
 for(const [username,role,old] of uatOperators){
  const existing=(await db.query('SELECT id,username,role,roles_json FROM users WHERE username=ANY($1::text[]) FOR UPDATE',[[username,old]])).rows;
  if(existing.length>1)throw Error('Both '+old+' and '+username+' exist; resolve the account conflict before renaming.');
  if(existing.length&&![existing[0].role,...(existing[0].roles_json||[])].includes(role))throw Error('Existing '+username+' has a different role. Rename refused.');
  const roles=role==='Out Delivery'?['Out Delivery','Collection Agent']:[role];
  if(existing.length){await db.query('UPDATE users SET username=$2,password=$3,active=TRUE WHERE id=$1',[existing[0].id,username,'1234']);if(existing[0].username!==username)rename[existing[0].username]=username;}
  else await db.query(`INSERT INTO users(username,full_name,role,roles_json,password,mobile_number,warehouse_ids_json,active) VALUES($1,$2,$3,$4::jsonb,'1234',$5,'[]',TRUE)`,[username,'UAT '+role,role,JSON.stringify(roles),role==='Out Delivery'?'919000000001':'']);
  credentials.push({username,password:'1234',role});
 }
 for(const username of ['s1','s2','s3','s4','sm']){
  const result=await db.query("UPDATE users SET password='1234' WHERE username=$1 AND active=TRUE AND (role='Sales' OR roles_json ? 'Sales') RETURNING id",[username]);
  if(!result.rowCount)throw Error('Active sales account '+username+' is required.');credentials.push({username,password:'1234',role:username==='sm'?'Sales Manager':'Sales'});
 }
 for(const [old,name] of Object.entries(rename)){
  await db.query('UPDATE delivery_tasks SET assigned_to=$2 WHERE assigned_to=$1',[old,name]);
  await db.query('UPDATE delivery_consignments SET assigned_to=$2 WHERE assigned_to=$1',[old,name]);
  await db.query('UPDATE sales_collection_assignments SET collector_username=$2 WHERE collector_username=$1',[old,name]);
  await db.query('UPDATE retailer_collection_followups SET collector_username=$2 WHERE collector_username=$1',[old,name]);
  await db.query('UPDATE collection_visit_reports SET agent_username=$2 WHERE agent_username=$1',[old,name]);
 }
 for(const run of (await db.query('SELECT id,assignments,participants FROM uat_runs')).rows){
  const assignments=Object.fromEntries(Object.entries(run.assignments).map(([k,v])=>[k,rename[String(v)]||v]));const participants=run.participants.map((v:string)=>rename[v]||v);
  await db.query('UPDATE uat_runs SET assignments=$2::jsonb,participants=$3::jsonb WHERE id=$1',[run.id,JSON.stringify(assignments),JSON.stringify(participants)]);
 }
 return {credentials};
}
