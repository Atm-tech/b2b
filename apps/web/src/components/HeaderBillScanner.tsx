import {SidebarVectorIcon} from './navigation';
export function HeaderBillScanner({module}:{module:string}){
 return <button type="button" className="ghost-button header-bill-scan" aria-label="Scan bill QR" title="Scan bill QR" onClick={()=>window.dispatchEvent(new CustomEvent('bconnect-scan-bill',{detail:{module}}))}><SidebarVectorIcon view="Scan"/></button>;
}
