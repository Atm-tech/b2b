import {createContext,useContext,useMemo,useRef,useState,type ReactNode,type Dispatch,type SetStateAction} from 'react';
const QueueDrafts=createContext<Map<string,unknown>|null>(null);
/** Retain only draft data when a card leaves the visible page, not its DOM/loaders. */
export function useQueueDraft<T>(key:string,initial:T|(()=>T)):[T,Dispatch<SetStateAction<T>>]{
 const cache=useContext(QueueDrafts);
 const [value,setValue]=useState<T>(()=>cache?.has(key)?cache.get(key) as T:typeof initial==='function'?(initial as ()=>T)():initial);
 const update:Dispatch<SetStateAction<T>>=next=>setValue(previous=>{const value=typeof next==='function'?(next as (v:T)=>T)(previous):next;cache?.set(key,value);return value;});
 return [value,update];
}
export function PaginatedList<T>({items,renderItem,getKey,empty='No matching work.',searchable=true,resetKey,draftKey,listClassName='stack-list'}:{items:T[];renderItem:(item:T,index:number)=>ReactNode;getKey:(item:T)=>string;empty?:string;searchable?:boolean;resetKey?:string;draftKey?:(item:T)=>string;listClassName?:string}){
 const drafts=useRef(new Map<string,Map<string,unknown>>());
 const draftFor=(id:string)=>{let cache=drafts.current.get(id);if(!cache){cache=new Map();drafts.current.set(id,cache);}return cache;};
 const [query,setQuery]=useState(''),[position,setPosition]=useState({page:1,key:resetKey});
 const setPage=(page:number)=>setPosition({page,key:resetKey});
 const filtered=useMemo(()=>{const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);return words.length?items.filter(item=>words.every(word=>JSON.stringify(item).toLowerCase().includes(word))):items;},[items,query]);
 const pages=Math.max(1,Math.ceil(filtered.length/10)),current=position.key===resetKey?Math.min(position.page,pages):1,start=(current-1)*10;
 return <div className="operations-paged-list">{searchable&&items.length>1?<label className="operations-queue-search">Find order, party or product<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder="Search this queue..."/></label>:null}<div className={listClassName}>{filtered.slice(start,start+10).map((item,index)=><QueueDrafts.Provider key={getKey(item)} value={draftFor(draftKey?.(item)||getKey(item))}><div>{renderItem(item,start+index)}</div></QueueDrafts.Provider>)}{!filtered.length?<div className="empty-card">{empty}</div>:null}</div>{pages>1?<nav className="table-pagination" aria-label="Work queue pages"><span>{start+1}-{Math.min(start+10,filtered.length)} of {filtered.length}</span><div><button type="button" className="ghost-button" disabled={current===1} onClick={()=>setPage(1)}>First</button><button type="button" className="ghost-button" disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button><span>{current} / {pages}</span><button type="button" className="ghost-button" disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button><button type="button" className="ghost-button" disabled={current===pages} onClick={()=>setPage(pages)}>Last</button></div></nav>:null}</div>;
}
