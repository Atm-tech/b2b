import type {AxiosInstance} from 'axios';
import type {WorkflowKey,WorkflowState} from './workflowChannel';
type Listener={receive:(state:WorkflowState)=>void;visible:()=>boolean};
type Entry={key:WorkflowKey;token:string;listeners:Set<Listener>;state?:WorkflowState;loadedAt:number};
const entries=new Map<string,Entry>();
let timer:number|undefined,inFlight=false,scheduled=false;
let pollNow:(()=>Promise<void>)|undefined;
const interval=30000;
export function requestWorkflowPoll(){if(!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;void pollNow?.();});}}
export function publishWorkflowState(state:WorkflowState,token:string){
 for(const e of entries.values())if(e.token===token&&e.key.kind===state.kind&&(e.key.id===state.id||e.state?.id===state.id)){
  e.state=state;e.loadedAt=Date.now();for(const listener of e.listeners)listener.receive(state);
 }
}
/** One shared batch poll for mounted, visible work items, never one timer/card. */
export function subscribeWorkflowState(api:AxiosInstance,key:WorkflowKey,token:string,listener:Listener){
 const identity=token+'|'+key.kind+'|'+key.id;
 let entry=entries.get(identity);
 if(!entry){entry={key,token,listeners:new Set(),loadedAt:0};entries.set(identity,entry);}
 entry.listeners.add(listener);
 if(entry.state)listener.receive(entry.state);
 async function poll(){
  if(inFlight||document.visibilityState==='hidden'||navigator.onLine===false)return;
  const pending=[...entries.values()].filter(e=>Date.now()-e.loadedAt>=interval&&[...e.listeners].some(l=>l.visible()));
  if(!pending.length)return;
  inFlight=true;
  try{for(const auth of new Set(pending.map(e=>e.token))){
   const group=pending.filter(e=>e.token===auth);
   for(let i=0;i<group.length;i+=50){
    const batch=group.slice(i,i+50);
    // Failed lookups wait for the next tick instead of retrying on renders.
    for(const e of batch)e.loadedAt=Date.now();
    try{
     const {data}=await api.post<{states:WorkflowState[]}>('/workflow-channel/states',{keys:batch.map(e=>e.key)},{headers:{authorization:'Bearer '+auth}});
     for(let n=0;n<batch.length;n++){const state=data.states[n];if(!state)continue;const e=batch[n];if(e.state&&(e.state.version>state.version||(e.state.version===state.version&&e.state.channel===state.channel&&e.state.whatsappUrl===state.whatsappUrl)))continue;e.state=state;for(const l of e.listeners)l.receive(state);}
    }catch{/* Keep the last state; mutation leases are still checked server-side. */}
   }
  }}finally{inFlight=false;if([...entries.values()].some(e=>e.loadedAt===0&&[...e.listeners].some(l=>l.visible())))queueMicrotask(()=>void poll());}
 }
 if(timer===undefined){pollNow=poll;timer=window.setInterval(()=>void poll(),interval);window.addEventListener('focus',requestWorkflowPoll);document.addEventListener('visibilitychange',requestWorkflowPoll);}
 requestWorkflowPoll();
 return ()=>{entry!.listeners.delete(listener);if(!entry!.listeners.size)entries.delete(identity);if(!entries.size&&timer!==undefined){window.clearInterval(timer);timer=undefined;pollNow=undefined;window.removeEventListener('focus',requestWorkflowPoll);document.removeEventListener('visibilitychange',requestWorkflowPoll);}};
}
