import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
type Db=Pick<PoolClient,'query'>;
export type WorkflowKey={kind:string;id:string};
export type WorkflowLease=WorkflowKey&{version:number};
export type WorkflowChannel='App'|'WhatsApp';
type Context={channel:WorkflowChannel;leases:WorkflowLease[];phone?:string};
const context=new AsyncLocalStorage<Context>();
export const workflowContext=()=>context.getStore();
export const runWorkflow=<T>(value:Context,run:()=>T)=>context.run(value,run);
export const withoutWorkflow=<T>(run:()=>T)=>context.run(undefined as any,run);
export const workflowKinds=['warehouse-so','warehouse-po','warehouse-dco','delivery-dco','collection-so','delivery-exception','return-so','collection-visit'] as const;
export function validateWorkflowKey(key:WorkflowKey){if(!key||!workflowKinds.includes(key.kind as any)||typeof key.id!=='string'||!key.id.trim()||key.id.length>180)throw Error('Choose a valid SO, DCO or case.');return {kind:key.kind,id:key.id.trim()};}
export async function initializeWorkflowChannels(db:Db){await db.query(`
 CREATE TABLE IF NOT EXISTS workflow_channels(kind TEXT NOT NULL,entity_id TEXT NOT NULL,channel TEXT CHECK(channel IN ('App','WhatsApp')),version INTEGER NOT NULL DEFAULT 0,actor_id BIGINT,actor_name TEXT NOT NULL DEFAULT '',updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(kind,entity_id));
 CREATE TABLE IF NOT EXISTS workflow_channel_events(id UUID PRIMARY KEY,kind TEXT NOT NULL,entity_id TEXT NOT NULL,previous_channel TEXT,channel TEXT,version INTEGER NOT NULL,actor_id BIGINT NOT NULL,reason TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS workflow_whatsapp_actions(id UUID PRIMARY KEY,phone TEXT NOT NULL,action TEXT NOT NULL,leases JSONB NOT NULL,takeover BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS workflow_whatsapp_sessions(phone TEXT PRIMARY KEY,user_id BIGINT NOT NULL,leases JSONB NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 `);}
export async function workflowState(db:Db,key:WorkflowKey){key=validateWorkflowKey(key);return (await db.query('SELECT kind,entity_id AS id,channel,version,actor_name,updated_at FROM workflow_channels WHERE kind=$1 AND entity_id=$2',[key.kind,key.id])).rows[0]||{...key,channel:null,version:0,actor_name:''};}
export async function selectWorkflow(db:Db,key:WorkflowKey,channel:WorkflowChannel,actor:{id:number;fullName:string},takeover=false,expected?:number,reason=''){
 key=validateWorkflowKey(key);if(!['App','WhatsApp'].includes(channel))throw Error('Choose App or WhatsApp.');
 await db.query('INSERT INTO workflow_channels(kind,entity_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[key.kind,key.id]);
 const row=(await db.query('SELECT * FROM workflow_channels WHERE kind=$1 AND entity_id=$2 FOR UPDATE',[key.kind,key.id])).rows[0];
 if(takeover){if(!Number.isSafeInteger(expected)||expected!==row.version)throw Error('Channel changed. Refresh before taking over.');if(!reason.trim())throw Error('Enter a reset / takeover reason.');}
 else if(row.channel&&row.channel!==channel)throw Object.assign(Error(`${key.id} is open in ${row.channel}. Open there or reset and take over.`),{code:'WORKFLOW_CHANNEL_LOCKED',state:{...key,channel:row.channel,version:row.version}});
 if(row.channel===channel&&!takeover)return workflowState(db,key);
 const next=(await db.query('UPDATE workflow_channels SET channel=$3,version=version+1,actor_id=$4,actor_name=$5,updated_at=NOW() WHERE kind=$1 AND entity_id=$2 RETURNING kind,entity_id AS id,channel,version,actor_name,updated_at',[key.kind,key.id,channel,actor.id,actor.fullName])).rows[0];
 await db.query('INSERT INTO workflow_channel_events(id,kind,entity_id,previous_channel,channel,version,actor_id,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),key.kind,key.id,row.channel,channel,next.version,actor.id,takeover?reason.trim():'Selected in '+channel]);return next;
}
/** Shared row locks fence business commits against a concurrent takeover. */
export async function assertWorkflowContext(db:Db){const current=context.getStore();if(!current)return;for(const key of [...current.leases].sort((a,b)=>(a.kind+':'+a.id).localeCompare(b.kind+':'+b.id))){
 const row=(await db.query('SELECT channel,version FROM workflow_channels WHERE kind=$1 AND entity_id=$2 FOR SHARE',[key.kind,key.id])).rows[0];
 if(!row||row.channel!==current.channel||Number(row.version)!==Number(key.version))throw Object.assign(Error(`${key.id}: this screen/session was reset or taken over. Reopen the current App / WhatsApp routine.`),{code:'WORKFLOW_CHANNEL_STALE'});
 }}
