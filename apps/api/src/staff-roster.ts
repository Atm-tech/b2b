import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {UserRole} from '@aapoorti-b2b/domain';

type Db=Pick<PoolClient,'query'>;
export const staffRoster:{username:string;fullName:string;mobileNumber:string;roles:UserRole[]}[]=[
 {username:'amar',fullName:'AMAR SINGH BORILE',mobileNumber:'7987046155',roles:['Sales']},
 {username:'ashish',fullName:'ASHISH SINGH GAUR',mobileNumber:'9039707483',roles:['Sales']},
 {username:'deepak',fullName:'DEEPAK CHANDEL',mobileNumber:'7049375170',roles:['In Delivery','Out Delivery']},
 {username:'deepesh',fullName:'DEEPESH PANDEY',mobileNumber:'8225924758',roles:['Admin']},
 {username:'gaurav',fullName:'GAURAV OJHA',mobileNumber:'7067826995',roles:['Sales']},
 {username:'kalpana',fullName:'KALPANA SINGH',mobileNumber:'6264813120',roles:['Accounts']},
 {username:'pradeep',fullName:'PRADEEP MEENA',mobileNumber:'9685656014',roles:['Warehouse Manager']},
 {username:'pramod',fullName:'PRAMOD KUSHWAH',mobileNumber:'9981016889',roles:['Delivery']},
 {username:'ravi',fullName:'RAVI MARKAM',mobileNumber:'9098661172',roles:['Out Delivery','Collection Agent']},
 {username:'sachin',fullName:'SACHIN SAHU',mobileNumber:'8839212056',roles:['Sales']},
 {username:'seema',fullName:'SEEMA KHAN',mobileNumber:'9302636898',roles:['Accounts']},
 {username:'shubham',fullName:'SHUBHAM JARIYA',mobileNumber:'6264916490',roles:['Out Delivery','Collection Agent']},
 {username:'sudhir',fullName:'SUDHIR YADUWANSHI',mobileNumber:'9685577713',roles:['Warehouse Manager']}
];
export function hashStaffPassword(value:string){const salt=randomBytes(16).toString('hex');return 'scrypt$'+salt+'$'+scryptSync(value,salt,64).toString('hex');}
export function matchesStaffPassword(value:string,stored:string){
 if(!stored.startsWith('scrypt$'))return stored.toLowerCase()===value.trim().toLowerCase();
 const [,salt,hash]=stored.split('$');if(!/^[a-f0-9]{32}$/.test(salt||'')||!/^[a-f0-9]{128}$/.test(hash||''))return false;
 return timingSafeEqual(scryptSync(value,salt,64),Buffer.from(hash,'hex'));
}
/** Caller holds a transaction. Never reset a staff password on API restart. */
export async function initializeStaffRoster(db:Db){
 await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE');
 await db.query("SELECT pg_advisory_xact_lock(hashtextextended('staff-roster-2026-12-08',0))");
 const key='staff-roster-2026-12-08';if((await db.query('SELECT key FROM settings WHERE key=$1',[key])).rows.length)return;
 for(const person of staffRoster){
  const matches=(await db.query('SELECT id,username,full_name,mobile_number,role,roles_json FROM users WHERE lower(username)=$1 OR mobile_number=$2 FOR UPDATE',[person.username,person.mobileNumber])).rows;
  const exact=matches.filter(row=>row.username.toLowerCase()===person.username);
  const samePerson=matches.filter(row=>String(row.full_name).trim().split(/\s+/)[0].toLowerCase()===person.username&&[row.role,...row.roles_json||[]].includes(person.roles[0]));
  const existing=exact.length?exact:samePerson.length?samePerson:matches.length===1?matches:[];
  if(existing.length>1||exact.length&&exact[0].mobile_number&&exact[0].mobile_number!==person.mobileNumber||matches.length&&!existing.length)throw Error('Staff account conflict for '+person.username+'. Resolve the existing login before applying the roster.');
  if(existing.length){await db.query('UPDATE users SET username=$2,full_name=$3,mobile_number=$4,role=$5,roles_json=$6::jsonb,active=TRUE,password=$7,must_change_password=TRUE WHERE id=$1',[existing[0].id,person.username,person.fullName,person.mobileNumber,person.roles[0],JSON.stringify(person.roles),hashStaffPassword('1234')]);await db.query('DELETE FROM sessions WHERE user_id=$1',[existing[0].id]);
   if(existing[0].username!==person.username){
    for(const [table,column] of [['delivery_tasks','assigned_to'],['delivery_consignments','assigned_to'],['sales_collection_assignments','collector_username'],['retailer_collection_followups','collector_username'],['collection_visit_reports','agent_username'],['delivery_exceptions','agent_username']]){
     if((await db.query('SELECT to_regclass($1) AS name',[table])).rows[0]?.name)await db.query(`UPDATE ${table} SET ${column}=$2 WHERE ${column}=$1`,[existing[0].username,person.username]);
    }
    if((await db.query("SELECT to_regclass('stock_v2_workspaces') AS name")).rows[0]?.name){
     for(const row of (await db.query('SELECT warehouse_id,state FROM stock_v2_workspaces FOR UPDATE')).rows){let changed=false;for(const order of row.state.orders||[]){if(order.collectorUsername===existing[0].username){order.collectorUsername=person.username;changed=true;}}if(changed)await db.query('UPDATE stock_v2_workspaces SET state=$2::jsonb,revision=revision+1 WHERE warehouse_id=$1',[row.warehouse_id,JSON.stringify(row.state)]);}
    }
   }
  }
  else await db.query(`INSERT INTO users(username,full_name,mobile_number,role,roles_json,warehouse_ids_json,password,active,must_change_password) VALUES($1,$2,$3,$4,$5::jsonb,'[]'::jsonb,$6,TRUE,TRUE)`,[person.username,person.fullName,person.mobileNumber,person.roles[0],JSON.stringify(person.roles),hashStaffPassword('1234')]);
 }
 await db.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username=ANY($1::text[]))",[['s1','s2','s3','s4']]);
 await db.query('UPDATE users SET active=FALSE WHERE username=ANY($1::text[])',[['s1','s2','s3','s4']]);
 await db.query('INSERT INTO settings(key,value_json) VALUES($1,$2::jsonb)',[key,JSON.stringify({appliedAt:new Date().toISOString(),usernames:staffRoster.map(p=>p.username)})]);
}
export async function changeInitialPassword(db:Db,userId:number,token:string,password:unknown){
 if(typeof password!=='string'||password.length<8||password.length>128||password.trim()!==password||password==='1234')throw Error('Choose a new password with 8-128 characters and no leading or trailing spaces.');
 const user=(await db.query('SELECT id,must_change_password FROM users WHERE id=$1 AND active=TRUE FOR UPDATE',[userId])).rows[0];
 if(!user?.must_change_password)throw Error('Initial password has already been changed. Sign in again.');
 if(!(await db.query('SELECT token FROM sessions WHERE user_id=$1 AND token=$2',[userId,token])).rows.length)throw Error('Session expired. Sign in again.');
 await db.query('UPDATE users SET password=$2,must_change_password=FALSE WHERE id=$1',[userId,hashStaffPassword(password)]);
 await db.query('DELETE FROM sessions WHERE user_id=$1 AND token<>$2',[userId,token]);
}
