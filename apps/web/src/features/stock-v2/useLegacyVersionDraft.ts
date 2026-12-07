import {useEffect,useRef} from 'react';
import {api,WORKSPACE_DRAFT_KEY} from '../../app/shared';

type Binding={value:unknown;set:(value:any)=>void;initial:unknown};
export function useLegacyVersionDraft(userId:number|undefined,token:string,bindings:Record<string,Binding>){
 const latest=useRef(bindings);latest.current=bindings;
 const restored=useRef<number|undefined>(undefined);
 useEffect(()=>{
  if(!userId)return;
  const capture=(event:Event)=>{const d=(event as CustomEvent).detail;d.forms=Object.fromEntries(Object.entries(latest.current).map(([k,b])=>[k,k==='userForm'?{...(b.value as object),password:''}:b.value]));const counts:Record<string,number>={};d.fields=Array.from(document.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('.app-shell input,.app-shell select,.app-shell textarea,.cart-overlay input,.cart-overlay select,.cart-overlay textarea')).filter(n=>!['password','file','hidden'].includes(n.type)).map(n=>{const label=(n.closest('label')?.textContent||n.name||n.getAttribute('aria-label')||'').trim();const signature=`${label}|${n.type}`;return {label,type:n.type,index:counts[signature]=(counts[signature]??-1)+1,value:n.value,checked:(n as HTMLInputElement).checked};});};
  const discard=()=>{for(const b of Object.values(latest.current))b.set(structuredClone(b.initial));};
  window.addEventListener('bconnect-version-save',capture);window.addEventListener('bconnect-version-discard',discard);
  return()=>{window.removeEventListener('bconnect-version-save',capture);window.removeEventListener('bconnect-version-discard',discard);};
 },[userId]);
 useEffect(()=>{
  if(!userId||restored.current===userId)return;restored.current=userId;
  let cancelled=false;const stopOnEdit=(e:Event)=>{if(e.isTrusted)cancelled=true;};document.addEventListener('input',stopOnEdit,true);document.addEventListener('click',stopOnEdit,true);
  const apply=(draft:any)=>{if(cancelled||!draft)return;for(const [key,value] of Object.entries(draft.storage||{})){if(key.startsWith(`${WORKSPACE_DRAFT_KEY}:${userId}:`)&&!key.includes(':version-')&&!key.endsWith(':hold')&&typeof value==='string')localStorage.setItem(key,value);}for(const [k,value] of Object.entries(draft.forms||{}))latest.current[k]?.set(value);
   // Never replay unknown field events: some legacy status controls save immediately.
   // Main forms use their setters; catalog drafts use their existing storage hydration.
   window.dispatchEvent(new Event('bconnect-version-restored'));
  };
  const local=localStorage.getItem(`${WORKSPACE_DRAFT_KEY}:${userId}:version-old`);if(local){try{apply(JSON.parse(local));}catch{}}else api.get('/stock-v2/draft/old/workspace',{headers:{authorization:`Bearer ${token}`}}).then(r=>{if(!cancelled&&r.data){localStorage.setItem(`${WORKSPACE_DRAFT_KEY}:${userId}:version-old`,JSON.stringify(r.data.draft));apply(r.data.draft);}}).catch(()=>{});
  return()=>{cancelled=true;document.removeEventListener('input',stopOnEdit,true);document.removeEventListener('click',stopOnEdit,true);};
 },[userId,token]);
}
