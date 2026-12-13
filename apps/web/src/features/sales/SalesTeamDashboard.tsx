import { productCells } from "../../app/productRows";
import { SalesAnalyticsCharts } from "./SalesAnalyticsCharts";
import { useMemo,useState } from "react";
import { isSalesTeamManager, type AppSnapshot, type AppUser } from "@aapoorti-b2b/domain";
import { DataTable, MetricCard, Panel } from "../../components/ui";
import { formatDateTimeIst, formatMoney } from "../../app/shared";

export function SalesTeamDashboard({ snapshot, user, onDateRange }: { snapshot:AppSnapshot;user:AppUser;onDateRange:(range:{fromDate:string;toDate:string})=>void }) {
  const manager=isSalesTeamManager(user);
  const [person,setPerson]=useState("");
  const [from,setFrom]=useState(""),[to,setTo]=useState("");
  const orders=useMemo(()=>snapshot.salesOrders.filter(order=>manager?(!person||String(order.salesmanId)===person):order.salesmanId===user.id),[snapshot.salesOrders,manager,person,user.id]);
  const products=useMemo(()=>new Map(snapshot.products.map(p=>[p.sku,p])),[snapshot.products]);
  const warehouses=useMemo(()=>new Map(snapshot.warehouses.map(w=>[w.id,w])),[snapshot.warehouses]);
  const active=orders.filter(order=>order.status!=="Cancelled");
  const count=(lines:typeof orders)=>new Set(lines.map(order=>order.cartId||order.id)).size;
  const open=active.filter(order=>order.status!=="Closed"&&order.status!=="Delivered");
  const team=snapshot.users.filter(member=>member.role==="Sales"||member.roles?.includes("Sales"));
  if(!manager) return <Panel title="My orders" eyebrow={user.username}>
    <DataTable headers={["Order","Order date (IST)","Customer","Warehouse","Product","MRP","Quantity","Unit","Value","Status"]} rows={orders.map(order=>[order.cartId||order.id,formatDateTimeIst(order.createdAt),order.shopName,warehouses.get(order.warehouseId)?.name||order.warehouseId,...productCells(snapshot.products,order.productSku),order.quantity,products.get(order.productSku)?.unit||"",formatMoney(order.totalAmount),order.status])}/>
  </Panel>;
  return <Panel title={manager?"SM - Sales team overview":"My sales performance"} eyebrow={manager?"Sales manager - team monitoring":`${user.username} - personal stats`}>
    
    {manager?<div className="sales-person-filter" role="group" aria-label="Filter salesperson"><button type="button" className={!person?"primary-button":"ghost-button"} aria-pressed={!person} onClick={()=>setPerson("")}>All salespeople</button>{team.map(member=><button type="button" key={member.id} className={person===String(member.id)?"primary-button":"ghost-button"} aria-pressed={person===String(member.id)} onClick={()=>setPerson(String(member.id))}>{member.fullName} ({member.username})</button>)}</div>:null}
    <div className="form-grid">

      <label>From<input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label>
      <label>To<input type="date" value={to} min={from||undefined} onChange={event=>setTo(event.target.value)}/></label>
      <button type="button" className="primary-button" disabled={!from||!to||from>to} onClick={()=>onDateRange({fromDate:from,toDate:to})}>Load date range</button>
    </div>
    <div className="sales-performance-metrics">
      <MetricCard label="Orders" value={String(count(active))}/>
      <MetricCard label="Booked quantity" value={String(active.reduce((sum,order)=>sum+order.quantity,0))}/>
      <MetricCard label="Booked value" value={formatMoney(active.reduce((sum,order)=>sum+order.totalAmount,0))}/>
      <MetricCard label="Open orders" value={String(count(open))} tone="pending"/>
    </div>
    {manager?<SalesAnalyticsCharts orders={orders} team={team.filter(member=>!person||String(member.id)===person)} onPerson={setPerson}/>:null}
    {manager?<DataTable headers={["Salesperson","Login","Orders","Quantity","Booked value","Open orders"]} rows={team.filter(member=>!person||String(member.id)===person).map(member=>{const mine=active.filter(order=>order.salesmanId===member.id);return [member.fullName,member.username,count(mine),mine.reduce((sum,order)=>sum+order.quantity,0),formatMoney(mine.reduce((sum,order)=>sum+order.totalAmount,0)),count(mine.filter(order=>order.status!=="Closed"&&order.status!=="Delivered"))];})}/>:null}
    <DataTable headers={["Order","Order date (IST)","Salesperson","Customer","Warehouse","Product","MRP","Quantity","Unit","Value","Status"]} rows={orders.map(order=>[order.cartId||order.id,formatDateTimeIst(order.createdAt),order.salesmanName,order.shopName,warehouses.get(order.warehouseId)?.name||order.warehouseId,...productCells(snapshot.products,order.productSku),order.quantity,products.get(order.productSku)?.unit||"",formatMoney(order.totalAmount),order.status])}/>
  </Panel>;
}
