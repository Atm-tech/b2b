import {useEffect,useSyncExternalStore} from 'react';

let count=0;
const listeners=new Set<()=>void>();
const publish=()=>listeners.forEach(listener=>listener());
function subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};}
export function useActionPending(){return useSyncExternalStore(subscribe,()=>count>0,()=>false);}
function begin(){
 if(++count===1)publish();
 return ()=>{if(--count===0)publish();};
}
export function useBusyAction(busy:boolean){
 useEffect(()=>busy?begin():undefined,[busy]);
}
export async function trackAction<T>(work:()=>Promise<T>):Promise<T>{
 const finish=begin();
 try{return await work();}finally{finish();}
}

export function PendingModule(){
 useBusyAction(true);
 return null;
}
