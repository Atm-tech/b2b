import {useMemo,useState} from 'react';
import type {DeliveryDocket,SalesOrder} from '@aapoorti-b2b/domain';
import {PaginatedList} from '../../components/PaginatedList';

export function ReadyDocketPicker({dockets,orders,selectedIds,disabled,onChange}:{
 dockets:DeliveryDocket[];orders:SalesOrder[];selectedIds:string[];disabled:boolean;onChange:(ids:string[])=>void;
}){
 const [search,setSearch]=useState('');
 const groups=useMemo(()=>{
  const byOrder=new Map(orders.map(order=>[order.id,order]));
  const result=new Map<string,{id:string;customer:string;dockets:DeliveryDocket[]}>();
  for(const docket of dockets){
   if(docket.status!=='Ready'||docket.consignmentId)continue;
   const order=byOrder.get(docket.salesOrderId),id=order?.cartId||order?.id||docket.salesOrderId;
   const group=result.get(id)||{id,customer:docket.shopName||order?.shopName||'',dockets:[]};
   group.dockets.push(docket);result.set(id,group);
  }
  return [...result.values()];
 },[dockets,orders]);
 const eligible=new Set(groups.flatMap(group=>group.dockets.map(docket=>docket.id)));
 const visible=groups.filter(group=>(group.id+' '+group.customer).toLowerCase().includes(search.trim().toLowerCase()));
 return <div className="wide-field top-gap">
  <label>Find ready SO or customer<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="SO number or customer name"/></label>
  <PaginatedList items={visible} getKey={group=>group.id} searchable={false} empty="No matching ready SOs." resetKey={search} renderItem={group=>{
   const checked=group.dockets.every(docket=>selectedIds.includes(docket.id));
   return <label className="list-card big-checkbox"><input type="checkbox" disabled={disabled} checked={checked} onChange={event=>{
    const ids=selectedIds.filter(id=>eligible.has(id)&&!group.dockets.some(docket=>docket.id===id));
    onChange(event.target.checked?[...ids,...group.dockets.map(docket=>docket.id)]:ids);
   }}/><span/><div><strong>{group.id}</strong><p>{group.customer}</p><small>{group.dockets.length} product line(s) · {group.dockets.reduce((total,docket)=>total+docket.weightKg,0).toFixed(2)} kg</small></div></label>;
  }}/>
 </div>;
}
