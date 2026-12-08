import 'dotenv/config';
import {Pool} from 'pg';
import {importLegacyOpening} from '../apps/api/src/legacy-stock-opening.js';
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='require'?{rejectUnauthorized:false}:undefined});
const client=await pool.connect();
try{await client.query('BEGIN');console.log(JSON.stringify(await importLegacyOpening(client,'C21','2dabe9ed331b1ee285a8bf5cbf938a2f1675edc6516fcf553da0f61c8615dc80',process.argv.includes('--apply'))));await client.query(process.argv.includes('--apply')?'COMMIT':'ROLLBACK');}catch(error){await client.query('ROLLBACK');console.error(error instanceof Error?error.message:error);process.exitCode=1;}finally{client.release();await pool.end();}
