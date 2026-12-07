import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import express from 'express';
import {initializeStaffRoster,staffRoster,hashStaffPassword,matchesStaffPassword} from '../src/staff-roster.js';
import {createInitialPasswordRouter,initialPasswordBoundary} from '../src/initial-password-routes.js';

test('new passwords are salted and case-sensitive; existing legacy credentials still work',()=>{
 const first=hashStaffPassword('MyOwnPass42'),second=hashStaffPassword('MyOwnPass42');assert.notEqual(first,second);assert.ok(matchesStaffPassword('MyOwnPass42',first));assert.equal(matchesStaffPassword('myownpass42',first),false);assert.ok(matchesStaffPassword('1234','1234'));assert.equal(matchesStaffPassword('anything','scrypt$invalid$invalid'),false);
});
const url=process.env.STOCK_V2_TEST_DATABASE_URL;
test('staff rollout retires temporary accounts once, preserves history, and gates operations until password creation',{skip:!url},async()=>{
 assert.ok(['localhost','127.0.0.1','::1'].includes(new URL(url!).hostname));const pool=new Pool({connectionString:url}),schema='staff_'+randomUUID().replaceAll('-','');await pool.query(`CREATE SCHEMA ${schema}`);const db=new Pool({connectionString:url,options:'-c search_path='+schema});
 const transaction=async<T>(run:(c:any)=>Promise<T>)=>{const c=await db.connect();try{await c.query('BEGIN');const value=await run(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}};
 let server:ReturnType<typeof express.application.listen>|undefined;
 try{
  await db.query(`CREATE TABLE users(id SERIAL PRIMARY KEY,username TEXT UNIQUE,full_name TEXT,mobile_number TEXT DEFAULT '',role TEXT,roles_json JSONB DEFAULT '[]',warehouse_ids_json JSONB DEFAULT '[]',password TEXT,active BOOLEAN DEFAULT TRUE);CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id));CREATE TABLE settings(key TEXT PRIMARY KEY,value_json JSONB);CREATE TABLE history(owner_id INTEGER REFERENCES users(id));INSERT INTO users(username,password) VALUES('s1','1234'),('s2','1234'),('s3','1234'),('s4','1234'),('sm','preserved');INSERT INTO history SELECT id FROM users WHERE username='s1';INSERT INTO sessions SELECT 'old-'||username,id FROM users;`);
  await db.query(`INSERT INTO users(username,full_name,mobile_number,role,roles_json,password) VALUES('amas','Amar Sales','7987046155','Sales','["Sales"]','legacy'),('p','Amar Purchase','7987046155','Purchaser','["Purchaser"]','keep-me');INSERT INTO history SELECT id FROM users WHERE username='amas';`);const oldAmar=(await db.query("SELECT id FROM users WHERE username='amas'")).rows[0].id;
  await transaction(initializeStaffRoster);
  assert.equal((await db.query("SELECT id FROM users WHERE username='amar'")).rows[0].id,oldAmar);assert.equal((await db.query("SELECT password FROM users WHERE username='p'")).rows[0].password,'keep-me');
  const people=(await db.query('SELECT * FROM users WHERE username=ANY($1)',[staffRoster.map(p=>p.username)])).rows;assert.equal(people.length,13);assert.equal(new Set(people.map(p=>p.mobile_number)).size,13);assert.ok(people.every(p=>p.active&&p.must_change_password&&matchesStaffPassword('1234',p.password)));assert.equal((await db.query("SELECT * FROM users WHERE username IN ('s1','s2','s3','s4') AND active")).rowCount,0);assert.equal((await db.query('SELECT * FROM history JOIN users ON users.id=history.owner_id')).rowCount,2);assert.equal((await db.query("SELECT * FROM sessions WHERE token LIKE 'old-s_' AND token<>'old-sm'")).rowCount,0);
  const amar=people.find(p=>p.username==='amar');await db.query('INSERT INTO sessions VALUES($1,$2),($3,$2)',['initial',amar.id,'second-terminal']);
  const getUser=async(token:string)=>{const r=(await db.query('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=$1 AND u.active',[token])).rows[0];return r?{id:r.id,username:r.username,fullName:r.full_name,role:r.role,roles:r.roles_json,mustChangePassword:r.must_change_password}:null;};
  const app=express();app.use(express.json());app.use(initialPasswordBoundary(getUser as any));app.use('/auth',createInitialPasswordRouter({getUser:getUser as any,transaction}));app.get('/stock-v2/W',(_req,res)=>res.json({ok:true}));server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server!.once('listening',r));const base=`http://127.0.0.1:${(server.address() as any).port}`;
  const call=(path:string,password?:string,token='initial')=>fetch(base+path,{method:password===undefined?'GET':'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:password===undefined?undefined:JSON.stringify({password})});
  assert.equal((await call('/stock-v2/W')).status,403);assert.equal((await call('/auth/password','1234')).status,400);assert.equal((await call('/auth/password','MyOwnPass42','wrong')).status,401);assert.equal((await call('/auth/password','MyOwnPass42')).status,200);assert.equal((await call('/stock-v2/W')).status,200);assert.equal((await getUser('second-terminal')),null);assert.equal((await call('/auth/password','ReplaceAgain42')).status,400);
  await transaction(initializeStaffRoster);const after=(await db.query('SELECT password,must_change_password FROM users WHERE id=$1',[amar.id])).rows[0];assert.ok(matchesStaffPassword('MyOwnPass42',after.password));assert.equal(matchesStaffPassword('1234',after.password),false);assert.equal(after.must_change_password,false);assert.equal((await db.query("SELECT password FROM users WHERE username='sm'")).rows[0].password,'preserved');
  await db.query("DELETE FROM settings WHERE key='staff-roster-2026-12-08';UPDATE users SET mobile_number='wrong-person' WHERE username='ashish'");await assert.rejects(()=>transaction(initializeStaffRoster),/conflict for ashish/);assert.equal((await db.query('SELECT password FROM users WHERE id=$1',[amar.id])).rows[0].password,after.password,'A failed roster transaction cannot reset an earlier account');
 }finally{server?.close();await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();}
});
