import axios from "axios";
import { useEffect,useRef,useState } from "react";
import { api } from "../../app/shared";
import { notify,useFeedbackState} from "../../app/feedback";
const reservationApi=axios.create({baseURL:api.defaults.baseURL});
type Line={warehouseId:string;productSku:string;quantity:number};
export function useSalesReservation(token:string|undefined,key:string,warehouseId:string,items:{productSku:string;quantity:string}[]){
 const [id,setId]=useState(()=>localStorage.getItem(key+':hold')||crypto.randomUUID());
 const [strictStock,setStrictStock]=useState(false);
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useFeedbackState("error");
 const [availabilityError,setAvailabilityError]=useFeedbackState("error",{highlight:false});
 const stockKey=useRef('');stockKey.current=(token||'')+'|'+id;
 const availabilityFailure=useRef(''),stockFlight=useRef(false),policyToken=useRef('');
 const [availability,setAvailability]=useState<{warehouseId:string;productSku:string;available:number;availableForCart:number}[]>([]);
 const version=useRef<number|undefined>(undefined),queue=useRef<Promise<unknown>>(Promise.resolve()),last=useRef('');
 const latest=useRef(items);latest.current=items;
 const versionPaused=useRef(false);
 useEffect(()=>{const pause=(event:Event)=>{const detail=(event as CustomEvent).detail;versionPaused.current=detail.paused;if(detail.paused&&token){detail.tasks.push(queue.current.catch(()=>{}).then(async()=>{await reservationApi.delete('/sales-controls/carts/'+id,{headers:{authorization:'Bearer '+token}});version.current=undefined;last.current='';setId(crypto.randomUUID());}));}else if(!detail.paused){version.current=undefined;last.current='';setId(crypto.randomUUID());}};window.addEventListener('bconnect-version-pause',pause);return()=>window.removeEventListener('bconnect-version-pause',pause);},[token,id]);
 useEffect(()=>{if(token)localStorage.setItem(key+':hold',id);},[id,key,token]);
 async function refreshStock(){if(!token||stockFlight.current||versionPaused.current||document.body.classList.contains('bconnect-new-version'))return;stockFlight.current=true;const key=stockKey.current;try{const [stock,policy]=await Promise.all([reservationApi.get('/sales-controls/availability',{params:{cart:id},headers:{authorization:'Bearer '+token}}),policyToken.current===token?Promise.resolve(null):reservationApi.get('/sales-controls/policy',{headers:{authorization:'Bearer '+token}})]);if(key!==stockKey.current)return;setAvailability(current=>JSON.stringify(current)===JSON.stringify(stock.data)?current:stock.data);if(policy){setStrictStock(policy.data.strictStock);policyToken.current=token;}if(availabilityFailure.current){availabilityFailure.current='';setAvailabilityError('');}}catch(error:any){if(key!==stockKey.current)return;const message=error.response?.data?.message||'Available stock could not refresh. Retrying automatically.';if(message!==availabilityFailure.current){availabilityFailure.current=message;setAvailabilityError(message);}throw error;}finally{stockFlight.current=false;}}

 useEffect(()=>{if(!token)return;void refreshStock().catch(()=>{});const timer=setInterval(()=>{if(document.visibilityState==='visible')void refreshStock().catch(()=>{});},5000);return()=>clearInterval(timer);},[token,id]);
 function lines(values=latest.current,warehouse=warehouseId):Line[]{return values.map(line=>({warehouseId:warehouse,productSku:line.productSku,quantity:Number(line.quantity)})).sort((a,b)=>a.productSku.localeCompare(b.productSku));}
 async function reserve(values=latest.current,warehouse=warehouseId){
  if(!token||versionPaused.current)return;
  const requested=lines(values,warehouse),signature=JSON.stringify(requested);
  const task=queue.current.catch(()=>{}).then(async()=>{
   if(versionPaused.current)return;
   setBusy(true);setError('');setStatus('Reserving stock...');
   try{
    if(version.current===undefined){const {data}=await reservationApi.get('/sales-controls/carts/'+id,{headers:{authorization:'Bearer '+token}});if(data?.state==='Booked'||data?.state==='Released')throw Error('This cart was already completed. Clear the cart and start a new one.');version.current=data?.version;}
    const {data}=await reservationApi.put('/sales-controls/carts/'+id,{version:version.current,lines:requested},{headers:{authorization:'Bearer '+token}});
    version.current=data.version;last.current=signature;setStatus(requested.length?'Stock reserved for this cart (30 minute renewable hold)':'No stock reserved');void refreshStock().catch(()=>{});return data;
   }catch(error:any){const message=error.response?.data?.message||error.message||'Unable to reserve stock.';setError(message);setStatus('Stock not reserved');throw Error(message);}finally{setBusy(false);}
  });queue.current=task;return task;
 }
 useEffect(()=>{
  if(!token||!warehouseId||document.body.classList.contains('bconnect-new-version'))return;
  const signature=JSON.stringify(lines(items));
  if(signature===last.current)return;
  const timer=setTimeout(()=>{void reserve().catch(error=>notify(error.message,'error'));},250);
  return()=>clearTimeout(timer);
 },[token,id,warehouseId,JSON.stringify(items.map(item=>[item.productSku,item.quantity]))]);
 useEffect(()=>{if(!token)return;const timer=setInterval(()=>{if(document.visibilityState==='visible'&&!document.body.classList.contains('bconnect-new-version')&&latest.current.length)void reserve().catch(error=>notify(error.message,'error'));},60_000);return()=>clearInterval(timer);},[token,id,warehouseId]);
 async function release(){if(!token)return;await queue.current.catch(()=>{});await reservationApi.delete('/sales-controls/carts/'+id,{headers:{authorization:'Bearer '+token}});reset();}
 async function resume(nextId:string){if(!token||!nextId)return;await queue.current.catch(()=>{});if(nextId!==id)await reservationApi.delete('/sales-controls/carts/'+id,{headers:{authorization:'Bearer '+token}});version.current=undefined;last.current='';setAvailability([]);setStatus('Approved cart restored. Review and book.');setError('');setId(nextId);}
 function reset(){version.current=undefined;last.current='';setStatus('');setError('');setId(crypto.randomUUID());}
 return {id,busy,strictStock,error:error||availabilityError,status,reserve,release,reset,resume,lines,availability};
}
