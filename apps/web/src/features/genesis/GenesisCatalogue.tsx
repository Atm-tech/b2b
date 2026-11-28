import { useState } from "react";
import type { GenesisProduct } from "@aapoorti-b2b/domain";
import { searchGenesisProducts } from "./genesisSearch";
import { formatMoney } from "../../app/shared";
export function GenesisCatalogue({items,onSelect,disabled}:{items:GenesisProduct[];onSelect:(product:GenesisProduct)=>void;disabled:boolean}){
  const [query,setQuery]=useState(""),[limit,setLimit]=useState(50);
  const products=(query.trim()?searchGenesisProducts(items,query,items.length):[...items]).sort((a,b)=>a.article.localeCompare(b.article,"en",{sensitivity:"base",numeric:true}));
  return <details className="genesis-catalogue"><summary>Product catalogue (A–Z) | {items.length} items</summary><label>Search catalogue<input value={query} onChange={event=>{setQuery(event.target.value);setLimit(50);}} placeholder="Product name or barcode"/></label><div className="genesis-table-scroll"><table><thead><tr><th>Article (A–Z)</th><th>Barcode</th><th>Available</th><th>RSP</th><th/></tr></thead><tbody>{products.slice(0,limit).map(item=><tr key={item.barcode}><td>{item.article}</td><td>{item.barcode}</td><td>{item.availableQuantity||0}</td><td>{formatMoney(item.rsp)}</td><td><button className="ghost-button" disabled={disabled||!(item.availableQuantity||0)} onClick={()=>onSelect(item)}>Choose product</button></td></tr>)}</tbody></table></div><p>{Math.min(limit,products.length)} of {products.length} matching products</p>{limit<products.length?<button className="ghost-button" onClick={()=>setLimit(value=>value+50)}>Show more products</button>:null}</details>;
}
