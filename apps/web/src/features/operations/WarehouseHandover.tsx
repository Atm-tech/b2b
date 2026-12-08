import {useState} from 'react';
import type {AppUser,DeliveryTask} from '@aapoorti-b2b/domain';
export function WarehouseHandover({task,staff,onCommit}:{task:DeliveryTask;staff:AppUser[];onCommit:(body:DeliveryTask&{expectedStatus:DeliveryTask['status']})=>Promise<boolean|void>}){
 const [agent,setAgent]=useState(task.assignedTo||staff[0]?.username||''),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <form className="form-grid warehouse-handover" aria-label="DCO physical handover" onSubmit={async e=>{e.preventDefault();if(!checked||!agent||busy)return;setBusy(true);setError('');try{const ok=await onCommit({...task,assignedTo:agent,expectedStatus:task.status,status:'Handed Over',lastActionAt:new Date().toISOString()});if(ok===false)throw Error('Handover was not saved. Recheck the current DCO and try again.');}catch(e){setError(e instanceof Error?e.message:'Handover could not be saved.');}finally{setBusy(false);}}}>
  <h3 className="wide-field">Hand over this DCO</h3><p className="wide-field">Check every bill and packed quantity, then select the person taking the complete load.</p>
  <label>Delivery agent<select required value={agent} disabled={busy} onChange={e=>setAgent(e.target.value)}><option value="">Select delivery agent</option>{staff.map(u=><option key={u.id} value={u.username}>{u.fullName||u.username}</option>)}</select></label>
  <label className="checkbox-line wide-field"><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)}/> Goods checked and physically handed to this agent</label>
  {error&&<p role="alert" className="wide-field">{error}</p>}<button type="submit" className="primary-button" disabled={!checked||!agent||busy}>{busy?'Saving handover...':'Confirm DCO handover'}</button>
 </form>;
}
