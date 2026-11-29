import {useEffect,useRef,useState} from 'react';
import {copyTextToClipboard} from '../app/shared';
import {notify} from '../app/feedback';

export function CopyOrderReference({value,showButton=true,showNumber=true}:{value:string;showButton?:boolean;showNumber?:boolean}){
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),reset=useRef<ReturnType<typeof setTimeout>|null>(null),held=useRef(false),start=useRef({x:0,y:0});
 const [copied,setCopied]=useState(false);
 const clear=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;};
 useEffect(()=>()=>{clear();if(reset.current)clearTimeout(reset.current);},[]);
 async function copy(){try{await copyTextToClipboard(value);setCopied(true);notify('Order number copied.','success');if(reset.current)clearTimeout(reset.current);reset.current=setTimeout(()=>setCopied(false),1600);}catch{notify('Unable to copy the order number. Please try again.','error');}}
 return <span className="copy-order-reference" onClickCapture={e=>{if(held.current){e.preventDefault();e.stopPropagation();held.current=false;}}}>
  {showNumber?<span className="copy-order-number" title="Hold to copy order number" onPointerDown={e=>{if(e.button!==0)return;clear();held.current=false;start.current={x:e.clientX,y:e.clientY};timer.current=setTimeout(()=>{held.current=true;void copy();},550);}} onPointerMove={e=>{if(Math.hypot(e.clientX-start.current.x,e.clientY-start.current.y)>10)clear();}} onPointerUp={clear} onPointerLeave={clear} onPointerCancel={clear} onContextMenu={e=>e.preventDefault()}>{value}</span>:null}
  {showButton?<button type="button" className="ghost-button copy-order-button" aria-label={`Copy ${value}`} onClick={e=>{e.stopPropagation();void copy();}}>{copied?'Copied':'Copy'}</button>:null}
 </span>;
}
