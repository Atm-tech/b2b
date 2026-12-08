import {useEffect,useRef} from 'react';
/** Only one refresh at a time, while the mounted module is visible and online. */
export function useVisiblePolling(refresh:()=>Promise<unknown>,interval:number,onStop:()=>void){
 const host=useRef<HTMLSpanElement>(null),stop=useRef(onStop);stop.current=onStop;
 useEffect(()=>{
  let active=true,inFlight=false;
  const poll=async()=>{if(!active||inFlight||document.visibilityState==='hidden'||navigator.onLine===false||host.current?.closest('[hidden],details:not([open])'))return;inFlight=true;try{await refresh();}catch{/* The register owns its error display. */}finally{inFlight=false;}};
  void poll();const timer=window.setInterval(()=>void poll(),interval),wake=()=>void poll();
  document.addEventListener('visibilitychange',wake);document.addEventListener('toggle',wake,true);window.addEventListener('focus',wake);window.addEventListener('online',wake);
  return()=>{active=false;window.clearInterval(timer);stop.current();document.removeEventListener('visibilitychange',wake);document.removeEventListener('toggle',wake,true);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);};
 },[refresh,interval]);
 return host;
}
