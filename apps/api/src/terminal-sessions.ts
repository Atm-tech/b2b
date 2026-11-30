import {createHash,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
type Db=Pick<PoolClient,'query'>;
const tokenHash=(token:string)=>createHash('sha256').update(token).digest('hex');
export async function initializeTerminalSessions(db:Db){await db.query(`
 ALTER TABLE sessions ADD COLUMN IF NOT EXISTS session_id UUID NOT NULL DEFAULT gen_random_uuid();
 ALTER TABLE sessions ADD COLUMN IF NOT EXISTS terminal_id TEXT NOT NULL DEFAULT '';
 ALTER TABLE sessions ADD COLUMN IF NOT EXISTS terminal_label TEXT NOT NULL DEFAULT 'Existing terminal (device name not recorded)';
 ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
 CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(user_id,created_at DESC);
 CREATE TABLE IF NOT EXISTS session_revocations(token_hash TEXT PRIMARY KEY,user_id BIGINT NOT NULL,replacement_label TEXT NOT NULL,revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 `);}
export async function claimTerminalSession(db:Db,userId:number,input:{terminalId?:string;terminalLabel?:string;useHereFor?:string}){
 await db.query('SELECT pg_advisory_xact_lock(832110,$1::int)',[userId]);
 const existing=(await db.query('SELECT token,session_id,terminal_label,COALESCE(last_seen_at,created_at) AS last_seen_at FROM sessions WHERE user_id=$1 ORDER BY COALESCE(last_seen_at,created_at) DESC,session_id FOR UPDATE',[userId])).rows;
 // Temporary exception is based on the stored account, never a client flag.
 const account=(await db.query('SELECT username FROM users WHERE id=$1',[userId])).rows[0];
 const multiDevice=['p','s'].includes(String(account?.username||'').trim().toLowerCase());
 const newest=existing[0];
 if(!multiDevice&&newest&&input.useHereFor!==String(newest.session_id))return {conflict:true as const,sessionId:String(newest.session_id),terminalLabel:newest.terminal_label,lastSeenAt:newest.last_seen_at};
 const label=String(input.terminalLabel||'Browser terminal').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,100)||'Browser terminal';
 const terminalId=/^[0-9a-f-]{36}$/i.test(input.terminalId||'')?input.terminalId!:randomUUID();
 if(!multiDevice){
 for(const row of existing)await db.query('INSERT INTO session_revocations(token_hash,user_id,replacement_label) VALUES($1,$2,$3) ON CONFLICT(token_hash) DO NOTHING',[tokenHash(row.token),userId,label]);
 await db.query('DELETE FROM sessions WHERE user_id=$1',[userId]);
 }
 const token=randomUUID();
 await db.query('INSERT INTO sessions(token,user_id,session_id,terminal_id,terminal_label,last_seen_at) VALUES($1,$2,$3,$4,$5,NOW())',[token,userId,randomUUID(),terminalId,label]);
 await db.query("DELETE FROM session_revocations WHERE revoked_at<NOW()-INTERVAL '7 days'");
 return {conflict:false as const,token,multiDevice};
}
export async function terminalSessionStatus(db:Db,token:string){
 const row=(await db.query('SELECT s.terminal_label,s.user_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND u.active=TRUE',[token])).rows[0];
 if(row){await db.query("UPDATE sessions SET last_seen_at=NOW() WHERE token=$1 AND (last_seen_at IS NULL OR last_seen_at<NOW()-INTERVAL '30 seconds')",[token]);return {active:true as const,terminalLabel:row.terminal_label};}
 const revoked=(await db.query("SELECT replacement_label FROM session_revocations WHERE token_hash=$1 AND revoked_at>NOW()-INTERVAL '7 days'",[tokenHash(token)])).rows[0];
 return {active:false as const,code:revoked?'SESSION_TAKEN_OVER':'SESSION_EXPIRED',terminalLabel:revoked?.replacement_label||'',message:revoked?'This ID is now open on '+revoked.replacement_label+'.':'Session expired. Sign in again.'};
}
