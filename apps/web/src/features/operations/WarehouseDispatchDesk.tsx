import {useEffect,useState,type ReactNode} from 'react';
import type {AppSnapshot} from '@aapoorti-b2b/domain';
import {PackingRegister} from '../whatsapp/PackingRegister';
export function WarehouseDispatchDesk({focusKey,snapshot,token,children}:{focusKey?:string;snapshot:AppSnapshot;token:string;children:ReactNode}){
 const [tab,setTab]=useState<'dispatch'|'packing'>('dispatch');
 useEffect(()=>{if(focusKey)setTab('dispatch');},[focusKey]);
 return <section className="warehouse-dispatch-desk">{!focusKey&&<div className="operations-work-tabs" role="group" aria-label="Dispatch workspace"><button type="button" className={tab==='dispatch'?'primary-button':'ghost-button'} aria-pressed={tab==='dispatch'} onClick={()=>setTab('dispatch')}>SO / DCO / Handover</button><button type="button" className={tab==='packing'?'primary-button':'ghost-button'} aria-pressed={tab==='packing'} onClick={()=>setTab('packing')}>Packing recheck / approvals</button></div>}{tab==='dispatch'?children:<PackingRegister snapshot={snapshot} sessionToken={token}/>}</section>;
}
