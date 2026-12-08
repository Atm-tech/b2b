import {useEffect,useState} from 'react';
/** Old snapshots default to seven days; queue filters explicitly load the selected business dates. */
export function useBillQueueRange(from:string,to:string,enabled=true){
 const [loading,setLoading]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{if(!enabled||document.body.classList.contains('bconnect-new-version')){setLoading(false);setError('');return;}let live=true;const timer=window.setTimeout(()=>{if(from&&to&&from>to){setLoading(false);setError('From date must be on or before To date.');return;}setLoading(true);setError('');const detail={fromDate:from||'1900-01-01',toDate:to||'2999-12-31',tasks:[] as Promise<unknown>[]};window.dispatchEvent(new CustomEvent('bconnect-bill-range',{detail}));void Promise.all(detail.tasks).catch(()=>{if(live)setError('Bill dates could not load. Retry the filters.');}).finally(()=>{if(live)setLoading(false);});},250);return()=>{live=false;clearTimeout(timer);};},[from,to,enabled,reload]);
 return {loading,error,retry:()=>setReload(n=>n+1)};
}
