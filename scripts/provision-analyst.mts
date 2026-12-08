import 'dotenv/config';
import {Pool} from 'pg';
import {initializeAnalystAccount} from '../apps/api/src/analyst-access.js';
const p=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='require'?{rejectUnauthorized:false}:undefined});const c=await p.connect();
try{await c.query('BEGIN');await initializeAnalystAccount(c);const row=(await c.query("SELECT username,role,active,must_change_password FROM users WHERE username='ana'")).rows[0];await c.query('COMMIT');console.log(JSON.stringify(row));}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();await p.end();}
