import {createContext,useContext} from 'react';
import type {State} from './types';

type Controls = {
  state:State;
  userId:number;
  mutate:(action:string,payload:unknown)=>Promise<unknown>;
  refresh:()=>Promise<void>;
};
const ChequeContext=createContext<Controls|null>(null);
export const ChequeProvider=ChequeContext.Provider;

export function useChequeApproval(){
  const ctx=useContext(ChequeContext);
  const latest=(orderId:string)=>ctx?.state.chequeRequests?.slice().reverse().find(r=>r.orderId===orderId&&r.requesterId===ctx.userId);
  function select(orderId:string,mode:string){
    if(!ctx||!orderId||mode!=='Cheque')return;
    const current=latest(orderId);
    if(current?.status==='Pending'||current?.status==='Approved')return;
    void ctx.mutate('cheque-request',{orderId}).catch(()=>{});
  }
  function blocked(orderId:string,mode:string,reference:string){
    return Boolean(ctx&&mode==='Cheque'&&(!reference.trim()||latest(orderId)?.status!=='Approved'));
  }
  function notice(orderId:string,mode:string){
    if(!ctx||mode!=='Cheque'||!orderId)return null;
    const r=latest(orderId);
    return <div className="wide-field" role="status">
      {r?.status==='Approved'?<strong>SM approved up to Rs {r.limit.toFixed(2)}. Enter the cheque number.</strong>:
       r?.status==='Pending'?<>Waiting for SM approval. <button type="button" className="ghost-button" onClick={()=>void ctx.refresh()}>Check status</button></>:
       <>{r?.status==='Rejected'?'SM declined this request. ':''}<button type="button" className="ghost-button" onClick={()=>select(orderId,mode)}>Request SM approval</button></>}
    </div>;
  }
  return {select,blocked,notice,enabled:!!ctx};
}

export function ChequeInbox(){
  const ctx=useContext(ChequeContext);
  if(!ctx)return null;
  const pending=ctx.state.chequeRequests?.filter(r=>r.status==='Pending')||[];
  if(!pending.length)return null;
  return <section className="panel"><h2>Cheque approvals ({pending.length})</h2>
    {pending.map(r=>{
      const order=ctx.state.orders.find(o=>o.id===r.orderId);
      return <article key={r.id} className="list-card">
        <strong>{order?.party} - up to Rs {r.limit.toFixed(2)}</strong>
        <p>{order?.orderNumber||r.orderId} - {r.requester} - {new Date(r.createdAt).toLocaleString('en-IN')}</p>
        <div className="payment-card-actions">{['Approved','Rejected'].map(decision=>
          <button key={decision} type="button" className={decision==='Approved'?'primary-button':'ghost-button'}
            onClick={()=>void ctx.mutate('cheque-decision',{requestId:r.id,decision}).catch(()=>{})}>{decision==='Approved'?'Approve':'Reject'}</button>)}</div>
      </article>;
    })}
  </section>;
}
