import {useState,type Dispatch,type SetStateAction} from 'react';
type Entry<T>={revision:string;value:T};
/** A draft only resumes against the same saved job revision, account and workspace. */
export function useWarehouseDrafts<T>(storageKey:string,revisions:Map<string,string>):[Record<string,T>,Dispatch<SetStateAction<Record<string,T>>>]{
 const read=():Record<string,Entry<T>>=>{try{const value=JSON.parse(localStorage.getItem(storageKey)||'{}');return value&&typeof value==='object'?value:{};}catch{return {};}};
 const [state,setState]=useState(()=>({key:storageKey,rows:read()}));
 const valid=(rows:Record<string,Entry<T>>)=>Object.fromEntries(Object.entries(rows).filter(([key,row])=>row&&revisions.has(key)&&row.revision===revisions.get(key)).map(([key,row])=>[key,row.value])) as Record<string,T>;
 const values=valid(state.key===storageKey?state.rows:read());
 const update:Dispatch<SetStateAction<Record<string,T>>>=next=>setState(previous=>{const current=valid(previous.key===storageKey?previous.rows:read()),values=typeof next==='function'?next(current):next;const previousRows=previous.key===storageKey?previous.rows:read(),unseen=Object.entries(previousRows).filter(([key])=>!revisions.has(key));const edited=Object.entries(values).filter(([key])=>revisions.has(key)).map(([key,value])=>[key,{revision:revisions.get(key)!,value}] as [string,Entry<T>]);const rows=Object.fromEntries([...unseen,...edited].slice(-200));try{localStorage.setItem(storageKey,JSON.stringify(rows));}catch{/* Keep this screen's draft when browser storage is full. */}return {key:storageKey,rows};});
 return [values,update];
}
