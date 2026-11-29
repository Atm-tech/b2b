import axios from 'axios';
import {useEffect,useRef} from 'react';
import type {AxiosInstance} from 'axios';
export type SessionConflict={sessionId:string;terminalLabel:string;lastSeenAt:string};
export function browserTerminal(){
 const storageKey='b-connect-terminal-id';let id='';try{id=window.localStorage.getItem(storageKey)||'';}catch{}
 if(!/^[0-9a-f-]{36}$/i.test(id)){id=crypto.randomUUID();try{window.localStorage.setItem(storageKey,id);}catch{}}
 const ua=navigator.userAgent,os=/Android/i.test(ua)?'Android':/iPhone|iPad/i.test(ua)?'iPhone / iPad':/Windows/i.test(ua)?'Windows':/Macintosh/i.test(ua)?'Mac':'Device';
 const browser=/Edg\//.test(ua)?'Edge':/Firefox\//.test(ua)?'Firefox':/Chrome\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'App';
 return {terminalId:id,terminalLabel:`${os} / ${browser} · ${id.slice(0,6).toUpperCase()}`};
}
/** One lightweight session check; mutations still validate the bearer token. */
export function useTerminalSession(api:AxiosInstance,token:string,onMoved:(terminal:string)=>void){
 const callback=useRef(onMoved);callback.current=onMoved;
 useEffect(()=>{
  if(!token)return;
  const client=axios.create({baseURL:api.defaults.baseURL});let active=true,notified=false,pending:Promise<void>|null=null;
  const controller=new AbortController();
  function check():Promise<void>{
   if(pending)return pending;
   if(!active||notified||navigator.onLine===false)return Promise.resolve();
   pending=(async()=>{try{await client.get('/auth/session',{headers:{authorization:'Bearer '+token},signal:controller.signal});}
    catch(error:any){if(active&&error.response?.data?.code==='SESSION_TAKEN_OVER'&&!notified){notified=true;callback.current(String(error.response.data.terminalLabel||'another terminal'));}}
    finally{pending=null;}})();return pending;
  }
  const wake=()=>{if(document.visibilityState!=='hidden')void check();};
  wake();const timer=window.setInterval(wake,30000);document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake);
  const interceptor=api.interceptors.response.use(response=>response,async error=>{
   if([401,403].includes(error.response?.status)&&String(error.config?.headers?.authorization||'')==='Bearer '+token){if(pending)await pending;await check();}
   return Promise.reject(error);
  });
  return()=>{active=false;controller.abort();clearInterval(timer);api.interceptors.response.eject(interceptor);document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake);};
 },[api,token]);
}
