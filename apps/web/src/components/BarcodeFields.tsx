import {useRef} from 'react';

export function BarcodeFields({primary='', extra=[], onChange, locked=false, required=false}:{
  primary?:string;extra?:string[];onChange:(primary:string,extra:string[])=>void;locked?:boolean;required?:boolean
}){
  const group=useRef<HTMLDivElement>(null);
  const codes=[primary,...extra];
  function append(){
    onChange(primary,[...extra,'']);
    requestAnimationFrame(()=>group.current?.querySelectorAll('input')[codes.length]?.focus());
  }
  return <div className="wide-field" ref={group} style={{display:'grid',gap:8,minWidth:0}}>
    {codes.map((value,i)=>{
      const duplicate=!!value.trim()&&codes.slice(0,i).some(code=>code.trim()===value.trim());
      return <div key={i} style={{display:'flex',alignItems:'end',gap:8}}>
        <label style={{flex:1,minWidth:0}}>{i?'Additional barcode '+i:'Primary barcode'}
          <input type="text" autoComplete="off" placeholder="Scan or type barcode" value={value}
            readOnly={!i&&locked} required={!i&&(required||extra.some(x=>!!x.trim()))}
            ref={el=>el?.setCustomValidity(duplicate?'This barcode is already entered.':'')}
            onKeyDown={e=>{if(e.key==='Enter'){
              e.preventDefault();
              if(!value.trim()||duplicate)return;
              if(i===codes.length-1)append();else group.current?.querySelectorAll('input')[i+1]?.focus();
            }}}
            onChange={e=>{const next=[...codes];next[i]=e.target.value;onChange(next[0],next.slice(1))}}/>
          {duplicate&&<small role="alert">This barcode is already entered.</small>}
        </label>
        {i>0&&<button type="button" className="ghost-button" aria-label={'Remove barcode '+i} onClick={()=>onChange(primary,extra.filter((_,n)=>n!==i-1))}>Remove</button>}
      </div>
    })}
    <div><button type="button" className="ghost-button" onClick={append}>+ Add barcode</button></div>
    <small>All barcodes use the same article, MRP and stock.</small>
  </div>
}
