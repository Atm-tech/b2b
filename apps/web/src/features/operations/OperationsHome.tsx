import {pendingUrgency,pendingUrgencyLabel} from '../../components/pendingUrgency';
import {useEffect,useState} from 'react';
import {isFieldReturnUser,type AppSnapshot,type AppUser} from '@aapoorti-b2b/domain';
import {api,deliveryTasksForUser,isDeliveryTaskPending,orderPublicId,type ViewKey} from '../../app/shared';
import {SidebarVectorIcon} from '../../components/navigation';
import {useFeedbackState} from '../../app/feedback';
export function OperationsHome({snapshot,user,token,onOpen}:{snapshot:AppSnapshot;user:AppUser;token:string;onOpen:(view:ViewKey)=>void}){
 const roles=user.roles?.length?user.roles:[user.role],warehouse=roles.includes('Warehouse Manager'),field=isFieldReturnUser(user),delivery=roles.some(role=>['Delivery','In Delivery','Out Delivery'].includes(role)),collection=roles.includes('Collection Agent')||roles.includes('Delivery')||roles.includes('Out Delivery');
 const [returns,setReturns]=useState(0),[error,setError]=useFeedbackState('error',{highlight:false});
 useEffect(()=>{if(!warehouse&&!field)return;let active=true;async function load(){try{const {data}=await api.get<{transfers:{status:string}[]}>('/sales-return-transfers',{headers:{authorization:'Bearer '+token}});if(active){setReturns(data.transfers.filter(t=>warehouse?t.status==='Approved':!['Received','Rejected'].includes(t.status)).length);setError('');}}catch(err:any){if(active)setError(err.response?.data?.message||'Unable to refresh return queue.');}}void load();const timer=window.setInterval(()=>void load(),15000);return()=>{active=false;window.clearInterval(timer);};},[token,warehouse,field]);
 const scope=new Set(user.warehouseIds||[]),permitted=(id:string)=>!scope.size||scope.has(id);
 const inbound=new Set(snapshot.purchaseOrders.filter(o=>permitted(o.warehouseId)&&!['Received','Closed','Cancelled'].includes(o.status)&&o.quantityReceived<o.quantityOrdered).map(orderPublicId)).size;
 const outbound=new Set(snapshot.salesOrders.filter(o=>permitted(o.warehouseId)&&!['Out for Delivery','Delivered','Closed','Cancelled'].includes(o.status)).map(orderPublicId)).size;
 const tasks=deliveryTasksForUser(snapshot,user),newTasks=tasks.filter(t=>t.status==='Planned'),active=tasks.filter(t=>t.status!=='Planned'&&isDeliveryTaskPending(t));
 const tiles:{view:ViewKey;title:string;note:string;count?:number;tone:string}[]=warehouse?[
 {view:'Receipts',title:'Receive goods',note:'Check incoming quantity and proof',count:inbound,tone:'mint'},
 {view:'WarehouseDispatch',title:'Dispatch orders',note:'Check, pack and hand over',count:outbound,tone:'blue'},
 {view:'ReturnReceiving',title:'Receive returns',note:'SM-approved returns to inspect',count:returns,tone:'amber'},
 {view:'Stock',title:'Check stock',note:'Available, reserved and blocked',tone:'plain'}
 ]:[...(delivery?[{view:'CurrentDelivery' as ViewKey,title:'My active jobs',note:'Continue the next stop',count:active.length,tone:'mint'},{view:'NewAssignment' as ViewKey,title:'New assignments',note:'Accept assigned work',count:newTasks.length,tone:'blue'}]:[]),...(collection?[{view:'Payments' as ViewKey,title:'Collect payment',note:'Choose party, amount and proof',tone:'amber'}]:[]),...(field?[{view:'SalesReturns' as ViewKey,title:'Return to warehouse',note:'Assigned SOs / SM approval / receipt',count:returns,tone:'plain'}]:[])];
 return <section className="operations-hub"><header className="operations-hub-head"><div><span className="eyebrow">{warehouse?'Warehouse desk':collection&&delivery?'Delivery + Collection':delivery?'My delivery desk':'My collection desk'}</span><h2>{warehouse?'Warehouse':'My jobs'}</h2><small>{user.fullName} / {user.username}</small></div><span className="operations-role-mark" aria-hidden="true"><SidebarVectorIcon view={warehouse?'Stock':'CurrentDelivery'}/></span></header>
 <div className="operations-hub-grid">{tiles.map(tile=><button key={tile.view} type="button" className={'operations-hub-card tone-'+tile.tone+(tile.count!==undefined?' queue-urgency queue-'+pendingUrgency(tile.count):'')} onClick={()=>onOpen(tile.view)}><div className="operations-hub-card-top"><SidebarVectorIcon view={tile.view}/>{tile.count!==undefined?<span className="operations-work-count">{tile.count}</span>:null}</div><strong>{tile.title}</strong>{tile.count!==undefined&&<small className="queue-urgency-label">{pendingUrgencyLabel(tile.count)}</small>}<small>Open &rarr;</small></button>)}</div>
 {error?<p className="message error" role="alert">{error}</p>:null}</section>;
}
