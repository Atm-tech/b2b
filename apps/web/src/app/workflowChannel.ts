import type {AxiosInstance} from 'axios';
export type WorkflowKey={kind:string;id:string};
export type WorkflowState=WorkflowKey&{ownedByMe?:boolean;channel:'App'|'WhatsApp'|null;version:number;actor_name?:string;whatsappUrl?:string};
const selected=new Map<string,WorkflowState>();
export const workflowKey=(k:WorkflowKey)=>k.kind+':'+k.id;
export function rememberWorkflow(state:WorkflowState){const previous=selected.get(workflowKey(state));selected.set(workflowKey(state),state);if(previous&&previous.version!==state.version)window.dispatchEvent(new window.CustomEvent('workflow-channel-reset',{detail:{kind:state.kind,id:state.id}}));}
export function forgetWorkflow(key:WorkflowKey){selected.delete(workflowKey(key));}
export function clearWorkflowSelections(){selected.clear();}
export async function selectWorkflowInApp(api:AxiosInstance,key:WorkflowKey,token:string){
 const auth={headers:{authorization:'Bearer '+token}};
 const {data}=await api.post<WorkflowState>('/workflow-channel/state',key,auth);
 if(data.channel==='WhatsApp'){window.dispatchEvent(new window.CustomEvent('workflow-channel-blocked',{detail:data}));throw Error(`${key.id} is open in WhatsApp. Reset & take over to continue here.`);}
 const state=(await api.post<WorkflowState>('/workflow-channel/select',{...key,channel:'App'},auth)).data;rememberWorkflow(state);return state;
}
export function installWorkflowChannels(api:AxiosInstance){
 api.interceptors.request.use(async config=>{
  // Genesis-only logins cannot access sales workflow channels. Genesis authorizes its own writes.
  if(['get','head','options'].includes(String(config.method||'get').toLowerCase())||/^\/(?:auth|stock-v2|genesis-backup)(?:\/|$)/.test(String(config.url))||String(config.url).startsWith('/workflow-channel')||!config.headers?.authorization)return config;
  let body=config.data;if(typeof body==='string'){try{body=JSON.parse(body);}catch{body={};}}if(typeof FormData!=='undefined'&&body instanceof FormData)body={};
  const auth={headers:{authorization:String(config.headers.authorization)}};
  const {data}=await api.post<{keys:WorkflowKey[]}>('/workflow-channel/resolve',{path:String(config.url).split('?')[0],body},auth);
  const leases:WorkflowState[]=[];
  for(const key of data.keys){let lease=selected.get(workflowKey(key));if(!lease){const response=await api.post<WorkflowState>('/workflow-channel/state',key,auth);if(response.data.channel==='WhatsApp'){
    window.dispatchEvent(new window.CustomEvent('workflow-channel-blocked',{detail:response.data}));throw Error(`${key.id} is open in WhatsApp. Use Open in WhatsApp or Reset & take over.`);
   }lease=(await api.post<WorkflowState>('/workflow-channel/select',{...key,channel:'App'},auth)).data;rememberWorkflow(lease);}leases.push(lease);}
  if(leases.length)config.headers.set('x-workflow-leases',JSON.stringify(leases.map(({kind,id,version})=>({kind,id,version}))));return config;
 });
}
