import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {initializeTerminalSessions,claimTerminalSession,terminalSessionStatus} from '../src/terminal-sessions.js';
const url=process.env.OPERATIONS_TEST_DATABASE_URL;
test('terminal login prompts first, confirms the current session, revokes old tokens and serializes competing logins',{skip:!url},async()=>{
 assert.ok(['localhost','127.0.0.1'].includes(new URL(url!).hostname));
 const pool=new pg.Pool({connectionString:url});const schema='terminal_'+randomUUID().replaceAll('-','');await pool.query(`CREATE SCHEMA ${schema}`);
 const scoped=new pg.Pool({connectionString:url,options:'-c search_path='+schema});
 const run=async<T>(action:(db:pg.PoolClient)=>Promise<T>)=>{const db=await scoped.connect();try{await db.query('BEGIN');const result=await action(db);await db.query('COMMIT');return result;}catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}};
 try{await scoped.query('CREATE TABLE users(id BIGINT PRIMARY KEY,active BOOLEAN);CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id BIGINT,created_at TIMESTAMPTZ DEFAULT NOW());INSERT INTO users VALUES(1,TRUE),(2,TRUE)');await initializeTerminalSessions(scoped);
  const a=await run(db=>claimTerminalSession(db,1,{terminalLabel:'Warehouse PC'}));assert.equal(a.conflict,false);if(a.conflict)throw Error('Unexpected conflict');
  const b=await run(db=>claimTerminalSession(db,1,{terminalLabel:'Delivery phone'}));assert.equal(b.conflict,true);if(!b.conflict)throw Error('Missing prompt');assert.equal(b.terminalLabel,'Warehouse PC');assert.equal('token' in b,false);assert.equal((await terminalSessionStatus(scoped,a.token)).active,true);
  const wrong=await run(db=>claimTerminalSession(db,1,{terminalLabel:'Delivery phone',useHereFor:randomUUID()}));assert.equal(wrong.conflict,true);assert.equal((await terminalSessionStatus(scoped,a.token)).active,true);
  const switched=await run(db=>claimTerminalSession(db,1,{terminalLabel:'Delivery phone',useHereFor:b.sessionId}));assert.equal(switched.conflict,false);if(switched.conflict)throw Error('Unexpected conflict');
  const old=await terminalSessionStatus(scoped,a.token);assert.equal(old.active,false);assert.equal((old as any).code,'SESSION_TAKEN_OVER');assert.equal(old.terminalLabel,'Delivery phone');assert.equal((await terminalSessionStatus(scoped,switched.token)).active,true);
  const staleConfirmation=await run(db=>claimTerminalSession(db,1,{terminalLabel:'Third device',useHereFor:b.sessionId}));assert.equal(staleConfirmation.conflict,true);assert.equal((await scoped.query('SELECT COUNT(*)::int AS n FROM sessions WHERE user_id=1')).rows[0].n,1);
  const competing=await Promise.all([run(db=>claimTerminalSession(db,2,{terminalLabel:'A'})),run(db=>claimTerminalSession(db,2,{terminalLabel:'B'}))]);assert.equal(competing.filter(s=>!s.conflict).length,1);assert.equal(competing.filter(s=>s.conflict).length,1);
  await scoped.query("INSERT INTO users VALUES(3,TRUE);INSERT INTO sessions(token,user_id) VALUES('legacy-one',3),('legacy-two',3)");
  const legacy=await run(db=>claimTerminalSession(db,3,{terminalLabel:'New PC'}));assert.equal(legacy.conflict,true);assert.equal((await scoped.query('SELECT COUNT(*)::int AS n FROM sessions WHERE user_id=3')).rows[0].n,2,'a prompt must not log out existing terminals');
  if(!legacy.conflict)throw Error('Missing legacy confirmation');await run(db=>claimTerminalSession(db,3,{terminalLabel:'New PC',useHereFor:legacy.sessionId}));assert.equal((await terminalSessionStatus(scoped,'legacy-one')).active,false);assert.equal((await terminalSessionStatus(scoped,'legacy-two')).active,false);
  const audit=(await scoped.query('SELECT token_hash FROM session_revocations')).rows;assert.ok(audit.every(row=>row.token_hash.length===64&&row.token_hash!==a.token));
  await scoped.query('UPDATE users SET active=FALSE WHERE id=1');assert.equal((await terminalSessionStatus(scoped,switched.token)).active,false);
 }finally{await scoped.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();}
});
