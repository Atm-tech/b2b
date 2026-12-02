import {createHash,createPublicKey,randomUUID,verify} from 'node:crypto';
import {createRequire} from 'node:module';
import {appendPosError,posLogActor} from './pos-error-log.js';
const require=createRequire(import.meta.url),Domain=require('./pos/offline-domain.cjs'),Ops=require('./pos/operations-core.cjs');
const fail=(message:string,status=409):never=>{throw Object.assign(Error(message),{status})};
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
function signature(device:any,text:string,signature:string){try{return verify('sha256',Buffer.from(text),{key:createPublicKey({key:Buffer.from(device.publicKey,'base64'),format:'der',type:'spki'}),dsaEncoding:device.format==='p1363'?'ieee-p1363':'der'},Buffer.from(signature,'base64'))}catch{return false}}
function init(db:any){db.offlineDevices??={};db.offlineLeases??={};db.offlineEvents??={};db.offlineAliases??={};db.offlineConflicts??=[]}
function proof(db:any,body:any,kind:string){const device=db.offlineDevices[body.deviceId];if(!device||device.revoked)fail('Offline device is not enrolled or has been revoked',403);if(typeof body.proof!=='string'||!signature(device,body.proof,body.signature))fail('Invalid device signature',403);const value=JSON.parse(body.proof);if(value.deviceId!==device.id||value.kind!==kind||Math.abs(Date.now()-value.at)>300000)fail('Device proof expired',403);return {device,value}}
function actor(db:any,authorization:string){const session=posLogActor(db,authorization);if(!session)fail('Sign in online first',401);return session}
function snapshot(db:any,lease:any,products:any[]){const user=db.users.find((u:any)=>u.id===lease.cashierId);const state={user:{id:user.id,name:user.name,role:user.role},terminal:lease.terminal,terminals:db.terminals.map(({code,...t}:any)=>t),points:db.points,stock:Object.fromEntries(Object.entries(lease.remaining).map(([id,qty])=>[lease.point+'|'+id,qty])),promotions:lease.promotions,customers:db.customers,bills:db.bills.filter((b:any)=>b.cashierId===user.id||Ops.manager(user)),users:[],payments:Domain.methods};return {lease:{...lease},products:lease.products||products,db:{...state,shifts:db.shifts.filter((s:any)=>s.id===lease.shiftId),drawers:db.drawers.filter((d:any)=>d.id===lease.drawerId),holds:db.holds.filter((h:any)=>h.shiftId===lease.shiftId),pettyCash:db.pettyCash.filter((p:any)=>p.drawerId===lease.drawerId),returns:db.returns.filter((r:any)=>r.drawerId===lease.drawerId),settlements:[],audit:[]},device:db.offlineDevices[lease.deviceId]}}
export function offlineGuard(db:any,path:string,body:any,authorization:string){init(db);const session=posLogActor(db,authorization);if(!session)return;const terminal=body?.terminal||session.terminal;const lease=Object.values(db.offlineLeases).find((l:any)=>l.status==='active'&&(l.terminal===terminal||l.shiftId===body?.id));if(lease&&['/checkout','/petty-cash','/returns','/session/close','/hold/save','/hold/recall','/hold/discard','/drawer/close'].includes(path))fail('This counter has an offline allocation. Use its enrolled device and sync/close that counter before another device changes it.');}
export function offlineRoute(db:any,path:string,method:string,body:any,authorization:string,products:any[]){
 if(!path.startsWith('/offline/'))return undefined;init(db);
 if(path==='/offline/enroll'&&method==='POST'){
  const s=actor(db,authorization);if(!/^[a-zA-Z0-9-]{16,80}$/.test(body.deviceId||'')||!['der','p1363'].includes(body.format))fail('Invalid device identity',400);
  const candidate={id:body.deviceId,publicKey:body.publicKey,format:body.format};if(typeof body.proof!=='string'||!signature(candidate,body.proof,body.signature))fail('Prove possession of this device key',403);const signed=JSON.parse(body.proof);if(signed.deviceId!==candidate.id||signed.kind!=='enroll'||Math.abs(Date.now()-signed.at)>300000)fail('Enrollment proof expired',403);
  const old=db.offlineDevices[candidate.id];if(old&&(old.publicKey!==candidate.publicKey||old.format!==candidate.format||old.revoked))fail('Device identity already exists with another key',403);
  return db.offlineDevices[candidate.id]??=( {...candidate,code:'D'+String(Object.keys(db.offlineDevices).length+1).padStart(4,'0'),createdAt:new Date().toISOString(),createdBy:s.user.id,lastSequence:0} );
 }
 if(path==='/offline/prepare'&&method==='POST'){
  const s=actor(db,authorization),{device,value}=proof(db,body,'prepare'),context=Ops.saleContext(db,s.user,s.terminal);const units=value.unitsPerProduct;
  if(!Number.isSafeInteger(units)||units<1||units>1000)fail('Choose 1 to 1,000 units per product',400);
  const existing:any=Object.values(db.offlineLeases).find((l:any)=>l.status==='active'&&(l.deviceId===device.id||l.shiftId===context.shift.id));if(existing){if(existing.deviceId!==device.id||existing.cashierId!==s.user.id)fail('This session is allocated to another device');return snapshot(db,existing,products)}
  const remaining:Record<string,number>={};for(const p of products){const key='MAIN|'+p.id,qty=Math.min(units,db.stock[key]||0);if(qty>0)remaining[p.id]=qty}if(!Object.keys(remaining).length)fail('Receive opening stock before allocating offline stock');
  // Transfer available stock to this device's exclusive reservation. Never auto-release on expiry.
  for(const [id,qty] of Object.entries(remaining))db.stock['MAIN|'+id]-=qty;
  const lease={id:randomUUID(),deviceId:device.id,cashierId:s.user.id,cashier:s.user.name,role:s.user.role,terminal:s.terminal,point:'MAIN',shiftId:context.shift.id,drawerId:context.drawer.id,issuedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),status:'active',domainVersion:1,products:structuredClone(products),promotions:structuredClone(db.promotions),remaining,allocated:{...remaining}};
  db.offlineLeases[lease.id]=lease;db.audit.push({at:new Date().toISOString(),user:s.user.id,action:'Offline stock allocated to '+device.code,leaseId:lease.id});return snapshot(db,lease,products);
 }
 if(path==='/offline/snapshot'&&method==='POST'){const s=actor(db,authorization),{device}=proof(db,body,'snapshot');const lease:any=Object.values(db.offlineLeases).find((l:any)=>l.deviceId===device.id&&l.cashierId===s.user.id&&l.status==='active');if(!lease)fail('No active allocation for this device',404);return snapshot(db,lease,products)}
 if(path==='/offline/admin'&&method==='GET'){const s=actor(db,authorization);if(s.user.role!=='admin')fail('Administrator access required',403);return {devices:Object.values(db.offlineDevices).map((d:any)=>({id:d.id,code:d.code,lastSequence:d.lastSequence,lastSync:d.lastSync})),leases:Object.values(db.offlineLeases).map(({products,promotions,...l}:any)=>l),conflicts:db.offlineConflicts.slice(-100)}}
 if(path==='/offline/batch'&&method==='POST'){
  const device=db.offlineDevices[body.deviceId];if(!device||device.revoked||typeof body.payload!=='string'||body.payload.length>700000||!signature(device,body.payload,body.signature))fail('Invalid sync signature or revoked device',403);
  const batch=JSON.parse(body.payload);if(batch.deviceId!==device.id||!Array.isArray(batch.events)||batch.events.length>50)fail('Invalid sync batch',400);const accepted:any[]=[];let blocked:any=null;
  for(const event of batch.events){const hash=digest(Domain.canonical(event));const old=db.offlineEvents[event.id];if(old){if(old.deviceId!==device.id||old.hash!==hash){blocked={id:event.id,reason:'Transaction ID belongs to different content or device'};break}accepted.push(old.ack);continue}
   const before=structuredClone(db);try{
    if(!/^[0-9a-f-]{36}$/i.test(event.id||'')||!Number.isSafeInteger(event.sequence)||event.sequence!==device.lastSequence+1)fail('Missing or out-of-order device sequence');
    const lease=db.offlineLeases[event.leaseId];if(!lease||lease.deviceId!==device.id)fail('Transaction allocation belongs to another device');if(event.domainVersion!==1)fail('Unsupported offline business rules');
    const occurred=Date.parse(event.at);if(!Number.isFinite(occurred)||occurred<Date.parse(lease.issuedAt)-300000||(!['log','session-close'].includes(event.kind)&&occurred>Date.parse(lease.expiresAt))||Date.now()-occurred>30*86400000)fail('Transaction is outside the offline allocation period');
    const user=db.users.find((u:any)=>u.id===lease.cashierId);if(!user)fail('Original cashier is unavailable');const s={user,terminal:lease.terminal};const p=event.payload||{};let result:any;
    if(event.kind==='log'){result=appendPosError(db,{source:p.source==='Printer'?'Printer':p.source==='Manual'?'Manual':'Frontend',message:p.message,category:p.category,path:p.path},s)}
    else{
     if(lease.status!=='active')fail('Offline session is already closed');
     if(event.kind==='customer'){if(!String(p.name||'').trim()||!/^\d{10}$/.test(p.phone))fail('Invalid customer');const customer=db.customers.find((c:any)=>c.phone===p.phone)||{id:p.id,name:p.name.trim(),phone:p.phone};if(!db.customers.some((c:any)=>c.id===customer.id))db.customers.push(customer);db.offlineAliases[device.id+'|'+p.id]=customer.id;result={customerId:customer.id}}
     else if(event.kind==='bill'){
      if(db.bills.some((b:any)=>b.id===p.id||b.requestId===p.requestId||b.number===p.number))fail('Bill reference already exists');const stock=Object.fromEntries(Object.entries(lease.remaining).map(([id,qty])=>[lease.point+'|'+id,qty]));const quote=Domain.quote(lease.products,lease.promotions,p.items,stock,lease.point);if(quote.total!==p.total||Domain.canonical(quote.lines)!==Domain.canonical(p.lines))fail('Offline price or item calculation differs from allocated rules');const payments=Domain.payments(p.payments,quote.total,Domain.methods);const number='EXH/'+device.code+'/'+String(event.sequence).padStart(8,'0');if(p.number!==number||p.id!==event.id)fail('Bill document key does not match device sequence');
      let customer=null;if(p.customer){const id=db.offlineAliases[device.id+'|'+p.customer.id]||p.customer.id;const master=db.customers.find((c:any)=>c.id===id&&c.phone===p.customer.phone);if(!master)fail('Customer has not synced');customer={...master,name:p.customer.name}}
      result={id:p.id,requestId:p.requestId,number,at:event.at,receivedAt:new Date().toISOString(),cashier:user.name,cashierId:user.id,deviceId:device.id,deviceSequence:event.sequence,leaseId:lease.id,terminal:lease.terminal,point:lease.point,drawerId:lease.drawerId,shiftId:lease.shiftId,customer,lines:quote.lines,total:quote.total,payments};for(const line of quote.lines)lease.remaining[line.id]-=line.qty;db.bills.push(result);
     }
     else if(event.kind==='hold-save'){if(!Array.isArray(p.items)||!p.items.length||p.items.some((l:any)=>!lease.products.some((x:any)=>x.id===l.id)||!Number.isSafeInteger(l.qty)||l.qty<1))fail('Invalid held items');if(db.holds.some((h:any)=>h.id===p.id))fail('Hold reference already exists');result={...p,cashier:user.name,cashierId:user.id,terminal:lease.terminal,shiftId:lease.shiftId,point:lease.point,at:event.at};db.holds.push(result)}
     else if(event.kind==='hold-recall'||event.kind==='hold-discard'){const hold=db.holds.find((h:any)=>h.id===p.id&&h.shiftId===lease.shiftId);if(!hold)fail('Held bill is missing or belongs to another session');db.holds=db.holds.filter((h:any)=>h.id!==hold.id);result={id:hold.id}}
     else if(event.kind==='petty-cash'){result=Ops.handle(db,s.user,s.terminal,'petty-cash',{...p,terminal:lease.terminal},{uuid:randomUUID});}
     else if(event.kind==='session-close'){
      result=Ops.handle(db,user,lease.terminal,'session/close',{id:lease.shiftId,counted:p.counted,notes:p.notes},{uuid:randomUUID});for(const [id,qty] of Object.entries(lease.remaining))db.stock[lease.point+'|'+id]=(db.stock[lease.point+'|'+id]||0)+Number(qty);lease.remaining={};lease.status='closed';lease.closedAt=new Date().toISOString();
     }else fail('Unsupported offline operation');
    }
    const ack={id:event.id,sequence:event.sequence,hash,documentId:result?.id||null};db.offlineEvents[event.id]={deviceId:device.id,hash,ack,at:new Date().toISOString()};device.lastSequence=event.sequence;accepted.push(ack);
   }catch(e:any){for(const key of Object.keys(db))delete db[key];Object.assign(db,before);blocked={id:event.id,sequence:event.sequence,reason:String(e.message||'Sync conflict')};db.offlineConflicts.push({...blocked,deviceId:device.id,at:new Date().toISOString()});if(db.offlineConflicts.length>200)db.offlineConflicts.shift();appendPosError(db,{source:'Server',category:'Offline sync conflict',message:blocked.reason+' · '+event.id,path:'/offline/batch'},null);break}
  }
  db.offlineDevices[device.id].lastSync=new Date().toISOString();return {accepted,blocked,lastSequence:db.offlineDevices[device.id].lastSequence};
 }
 fail('Unknown offline action',404);
}
