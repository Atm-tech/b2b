import axios from "axios";
import {useEffect,useRef} from 'react';
import {api} from '../../app/shared';
import {notify} from '../../app/feedback';
// Background polling must not inherit the last clicked form/button feedback scope.
const notificationApi=axios.create({baseURL:api.defaults.baseURL});
export function ReturnTransferNotifications({token}:{token:string}){
 const seen=useRef(new Set<string>()),lastFailure=useRef('');
 useEffect(()=>{let active=true;async function check(){try{const {data}=await notificationApi.get<{notifications:{id:string;message:string}[]}>('/sales-return-transfers/notifications',{headers:{authorization:'Bearer '+token}});if(!active)return;const ids:string[]=[];for(const item of data.notifications){if(!seen.current.has(item.id)){seen.current.add(item.id);notify(item.message,'info');}ids.push(item.id);}for(let i=0;i<ids.length;i+=100){if(!active)return;await notificationApi.post('/sales-return-transfers/notifications/read',{ids:ids.slice(i,i+100)},{headers:{authorization:'Bearer '+token}});}lastFailure.current='';}catch(error:any){if(!active)return;const message=error.response?.data?.message||'Return notifications could not load. Retrying automatically.';if(message!==lastFailure.current){lastFailure.current=message;notify(message,'error',{scope:null,background:true});}}}void check();const timer=window.setInterval(()=>void check(),15000);return()=>{active=false;window.clearInterval(timer);};},[token]);
 return null;
}
