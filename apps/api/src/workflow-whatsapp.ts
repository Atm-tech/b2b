import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {AppUser} from '@aapoorti-b2b/domain';
import {resolveWorkflowKey} from './workflow-channel-access.js';
import {workflowContext,withoutWorkflow,runWorkflow,selectWorkflow,workflowState,assertWorkflowContext,type WorkflowKey,type WorkflowLease} from './workflow-channel.js';
type Db=Pick<PoolClient,'query'>;type Message=Record<string,any>;
type Deps={transaction:<T>(run:(db:Db)=>Promise<T>)=>Promise<T>;query:(sql:string,args?:unknown[])=>Promise<{rows:any[];rowCount:number|null}>;send:(phone:string,body:string,buttons:{id:string;title:string}[])=>Promise<unknown>;reset:(phone:string,userId:number)=>Promise<void>};
type Actor=Pick<AppUser,'id'|'username'|'fullName'|'role'|'roles'>&{warehouseIds?:string[]};
export function workflowAppUrl(key:WorkflowKey){return (process.env.PUBLIC_WEB_URL||(process.env.NODE_ENV==='production'?'https://b2b-api-theta.vercel.app':'http://localhost:5173')).replace(/\/$/,'')+'/?workflowKind='+encodeURIComponent(key.kind)+'&workflowId='+encodeURIComponent(key.id);}
export function workflowWhatsAppUrl(key:WorkflowKey){if(['return-so','collection-visit'].includes(key.kind))return undefined;const phone=String(process.env.WHATSAPP_DISPLAY_PHONE||process.env.WHATSAPP_BUSINESS_PHONE||'').replace(/\D/g,'');return 'https://wa.me/'+phone+'?text='+encodeURIComponent('OPEN '+key.kind+' '+key.id);}
export async function bindWorkflowMessage(db:{query:(sql:string,args?:unknown[])=>Promise<unknown>},phone:string,message:Message){const ctx=workflowContext();if(!ctx||ctx.channel!=='WhatsApp'||ctx.phone!==phone||!ctx.leases.length)return message;
 const clone=structuredClone(message);const buttons=clone.interactive?.action?.buttons||[];const rows=(clone.interactive?.action?.sections||[]).flatMap((s:any)=>s.rows||[]);
 for(const button of [...buttons.map((b:any)=>b.reply),...rows]){if(!button?.id||String(button.id).startsWith('wf:'))continue;const id=randomUUID();await db.query('INSERT INTO workflow_whatsapp_actions(id,phone,action,leases) VALUES($1,$2,$3,$4::jsonb)',[id,phone,button.id,JSON.stringify(ctx.leases)]);button.id='wf:'+id;}
 return clone;
}
async function actionKeys(db:Db,action:string,u:Actor):Promise<WorkflowKey[]>{const p=action.split(':');let keys:WorkflowKey[]=[];const add=(kind:string,id:string)=>{if(id)keys.push({kind,id:decodeURIComponent(id)});};
 if(p[0]==='wa-so')add('warehouse-so',p[2]);
 if(p[0]==='wa-in')add('warehouse-po',p[2]);
 if(p[0]==='wa-dco'&&['add'].includes(p[1]))add('warehouse-so',p[2]);
 if(p[0]==='wa-dco'&&['open','handover'].includes(p[1]))add('warehouse-dco',p[2]);
 if(p[0]==='wa-delivery')add('delivery-dco',p[2]);
 if(['wa-collect','wa-mop','wa-cash','wa-proof'].includes(p[0])){const taskIndex=p[0]==='wa-proof'?4:p[0]==='wa-mop'||p[0]==='wa-cash'?3:2;const taskId=p[taskIndex],stopIndex=p[taskIndex+1];const t=(await db.query('SELECT route_json FROM delivery_tasks WHERE id=$1',[taskId])).rows[0];const s=t?.route_json?.[Number(stopIndex)];if(s){add('collection-so',s.orderId);add('delivery-dco',taskId);}}
 if(p[0]==='wa-ex')add(p[1]==='new'?'delivery-dco':'delivery-exception',p[2]);
 const resolved:WorkflowKey[]=[];for(const key of keys)resolved.push(await resolveWorkflowKey(db,key,u));return resolved;
}
async function entryAction(db:Db,key:WorkflowKey,u?:Actor){if(key.kind==='warehouse-so')return 'wa-so:order:'+encodeURIComponent(key.id);if(key.kind==='warehouse-po')return 'wa-in:po:'+encodeURIComponent(key.id);if(key.kind==='warehouse-dco')return 'wa-dco:open:'+encodeURIComponent(key.id);if(key.kind==='delivery-dco')return 'wa-delivery:task:'+key.id;if(key.kind==='delivery-exception')return 'wa-ex:view:'+key.id;
 if(key.kind==='collection-so'){const rows=(await db.query("SELECT id,route_json,assigned_to FROM delivery_tasks WHERE side='Sales' AND EXISTS(SELECT 1 FROM jsonb_array_elements(route_json) s WHERE s->>'orderId'=$1) ORDER BY created_at DESC",[key.id])).rows;const task=rows.find(t=>!u||[u.role,...u.roles].includes('Admin')||String(t.assigned_to||'').split(',').some((a:string)=>a.trim().toLowerCase()===u.username.toLowerCase()));if(task)return `wa-collect:now:${task.id}:${task.route_json.findIndex((s:any)=>s.orderId===key.id)}`;}
 return '';
}
export async function canOpenWhatsAppWorkflow(db:Db,key:WorkflowKey,u:Actor){if(key.kind.startsWith('warehouse-')&&![u.role,...u.roles].some(r=>['Admin','Warehouse Manager'].includes(r)))return false;return Boolean(await entryAction(db,key,u));}
const entryPattern=/^(?:wa-so:(?:order|amend|weight):|wa-in:po:|wa-dco:(?:add|open|handover):|wa-delivery:(?:task|stop):|wa-collect:now:|wa-ex:view:)/;
export async function guardWhatsAppWorkflow(message:Message,phone:string,u:Actor,deps:Deps,handle:(message:Message)=>Promise<boolean>):Promise<boolean>{
 let action=String((message.interactive?.button_reply||message.interactive?.list_reply)?.id||''),leases:WorkflowLease[]=[],bound=false;
 const text=String(message.text?.body||'').trim();let explicit:WorkflowKey|undefined;
 const open=/^OPEN ([a-z-]+) (.+)$/i.exec(text);if(open)explicit={kind:open[1].toLowerCase(),id:open[2]};
 async function blocked(keys:WorkflowKey[],detail:string){await withoutWorkflow(()=>deps.reset(phone,u.id));const states=await withoutWorkflow(()=>deps.transaction(async db=>{const out=[];for(const key of keys)out.push(await workflowState(db,key));return out;}));
  const id=randomUUID();await withoutWorkflow(()=>deps.query('INSERT INTO workflow_whatsapp_actions(id,phone,action,leases,takeover) VALUES($1,$2,$3,$4::jsonb,TRUE)',[id,phone,'takeover',JSON.stringify(states.map(s=>({kind:s.kind,id:s.id,version:s.version})))]));
  await withoutWorkflow(()=>deps.send(phone,`${detail}\n${states.map(s=>`${s.id}: Open in ${s.channel||'App / WhatsApp'}`).join('\n')}\nOpen in App: ${workflowAppUrl(keys[0])}\nReset & take over starts a fresh WhatsApp screen. Saved orders, money, proof and approvals remain recorded.`,[{id:'wft:'+id,title:'Reset & take over'}]));return true;
 }
 try{
  if(action.startsWith('wft:')){const b=(await deps.query("SELECT * FROM workflow_whatsapp_actions WHERE id::text=$1 AND phone=$2 AND takeover AND created_at>NOW()-INTERVAL '7 days'",[action.slice(4),phone])).rows[0];if(!b)throw Error('Takeover button expired. Open the item again.');
   leases=await withoutWorkflow(()=>deps.transaction(async db=>{const out=[];for(const old of b.leases){const key=await resolveWorkflowKey(db,old,u);out.push(await selectWorkflow(db,key,'WhatsApp',u,true,old.version,'Reset and take over from WhatsApp'));}return out;}));
   await withoutWorkflow(()=>deps.reset(phone,u.id));await deps.query('INSERT INTO workflow_whatsapp_sessions(phone,user_id,leases) VALUES($1,$2,$3::jsonb) ON CONFLICT(phone) DO UPDATE SET user_id=$2,leases=$3::jsonb,updated_at=NOW()',[phone,u.id,JSON.stringify(leases)]);
   return runWorkflow({channel:'WhatsApp',leases,phone},async()=>{const entry=await deps.transaction(db=>entryAction(db,leases[0],u));await deps.send(phone,'Taken over in WhatsApp. Open a fresh screen; previous buttons and unfinished inputs are invalid.',entry?[{id:entry,title:'Open fresh routine'}]:[]);if(!entry)await deps.send(phone,'Continue this case in App: '+workflowAppUrl(leases[0]),[]);return true;});
  }
  if(action.startsWith('wf:')){const b=(await deps.query("SELECT * FROM workflow_whatsapp_actions WHERE id::text=$1 AND phone=$2 AND NOT takeover AND created_at>NOW()-INTERVAL '7 days'",[action.slice(3),phone])).rows[0];if(!b)throw Error('This button expired. Open a fresh routine.');action=b.action;leases=b.leases;bound=true;message={...message,interactive:{button_reply:{id:action}}};}
  const isMenu=(!action&&/^(?:SO|IN|DCO|LIST|LIVE LIST|TOTAL|SUM|LIST COLLECTION|SETTLE|HELP|MENU|CANCEL)$/i.test(text))||(!bound&&['wa-dco:list','wa-dco:ready'].includes(action));
  if(isMenu){await deps.reset(phone,u.id);return withoutWorkflow(()=>handle(message));}
  if(!action&&!explicit){const s=(await deps.query("SELECT leases FROM workflow_whatsapp_sessions WHERE phone=$1 AND user_id=$2 AND updated_at>NOW()-INTERVAL '30 minutes'",[phone,u.id])).rows[0];leases=s?.leases||[];}
  if(!action&&!explicit&&!isMenu){
   const typed=/^(RECHECK|CHANGE|DELIVERED|COLLECT|CASH)\s+(\S+)/i.exec(text);
   if(typed){const kind=['RECHECK','CHANGE'].includes(typed[1].toUpperCase())?'warehouse-so':'delivery-dco';if(!leases.some(l=>l.kind===kind&&l.id.toLowerCase().endsWith(typed[2].toLowerCase())))throw Error('Select this exact SO / DCO from a fresh list before sending this command.');}
   if(/^(?:COLLECT|CASH)\s/i.test(text)&&leases.length){const parts=text.split(/\s+/);const tasks=(await deps.query("SELECT id,route_json FROM delivery_tasks WHERE id ILIKE '%'||$1",[parts[1]])).rows;const stop=tasks.length===1?tasks[0].route_json?.[Number(parts[2])-1]:null;if(!stop||!leases.some(l=>l.kind==='collection-so'&&l.id===stop.orderId))throw Error('Select Collect payment for this exact stop before entering its receipt.');}
   if(!leases.length&&(/^(?:AMEND|RECHECK|CHANGE|DELIVERED|COLLECT|CASH|AMOUNT)\b/i.test(text)||/^[\d.]+$/.test(text)||['image','document'].includes(String(message.type)))){await deps.reset(phone,u.id);throw Error('Open SO / IN / DCO / LIST and select the work item before sending proof, quantity or payment.');}
  }
  const flow=message.interactive?.nfm_reply?.response_json;let flowIds:string[]=[];if(flow){try{const reply=JSON.parse(String(flow));if(reply.kind==='dco_checkbox'&&Array.isArray(reply.selected_sos)&&reply.selected_sos.length<=20)flowIds=reply.selected_sos;}catch{throw Error('Invalid checkbox form. Open a fresh DCO form.');}}
  let keys=await deps.transaction(async db=>{if(explicit)return [await resolveWorkflowKey(db,explicit,u)];if(flowIds.length){const out=[];for(const id of flowIds)out.push(await resolveWorkflowKey(db,{kind:'warehouse-so',id},u));return out;}return actionKeys(db,action,u);});
  if(explicit&&!(await deps.transaction(db=>entryAction(db,keys[0],u)))){await deps.send(phone,'This case continues in App: '+workflowAppUrl(keys[0]),[]);return true;}
  if(explicit){const entry=await deps.transaction(db=>entryAction(db,keys[0],u));const additional=await deps.transaction(db=>actionKeys(db,entry,u));for(const key of additional)if(!keys.some(k=>k.kind===key.kind&&k.id===key.id))keys.push(key);}
  if(action&&!bound&&!entryPattern.test(action)&&keys.length){const states=await deps.transaction(async db=>Promise.all(keys.map(k=>workflowState(db,k))));if(states.some(s=>s.version>0))return blocked(keys,'This is an old button. Open a fresh screen or reset and take over.');}
  if(action&&!bound&&!entryPattern.test(action)&&/^(?:wa-so:|wa-in:|wa-dco:|wa-delivery:|wa-collect:|wa-mop:|wa-cash:|wa-proof:|wa-ex:)/.test(action))throw Error('This old button is no longer active. Open SO / DCO / LIST and select a fresh work item.');
  if(!keys.length&&!leases.length)return handle(message);
  if(leases.length){try{await runWorkflow({channel:'WhatsApp',leases,phone},()=>deps.transaction(assertWorkflowContext));}catch{return blocked(leases,'This screen was reset or taken over.');}}
  leases=await deps.transaction(async db=>{const out=[...leases];for(const key of keys)if(!out.some(l=>l.kind===key.kind&&l.id===key.id))out.push(await selectWorkflow(db,key,'WhatsApp',u));return out;});
  if((explicit||action&&!bound&&entryPattern.test(action))&&keys.length)await withoutWorkflow(()=>deps.reset(phone,u.id));
  await deps.query('INSERT INTO workflow_whatsapp_sessions(phone,user_id,leases) VALUES($1,$2,$3::jsonb) ON CONFLICT(phone) DO UPDATE SET user_id=$2,leases=$3::jsonb,updated_at=NOW()',[phone,u.id,JSON.stringify(leases)]);
  if(explicit){action=await deps.transaction(db=>entryAction(db,leases[0],u));if(!action){await deps.send(phone,'Open in App to continue this case: '+workflowAppUrl(leases[0]),[]);return true;}message={interactive:{button_reply:{id:action}}};}
  return await runWorkflow({channel:'WhatsApp',leases,phone},()=>handle(message));
 }catch(e:any){if(e.code==='WORKFLOW_CHANNEL_LOCKED'&&e.state)return blocked([e.state],e.message);if(e.code==='WORKFLOW_CHANNEL_STALE'&&leases.length)return blocked(leases,e.message);await withoutWorkflow(()=>deps.send(phone,e.message||'Unable to open this work item. Open a fresh routine.',[]));return true;}
}
