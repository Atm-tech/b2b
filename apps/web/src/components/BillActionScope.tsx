import {createContext,useContext,useMemo,type ReactNode} from 'react';
import type {AppSnapshot,BillQrTarget} from '@aapoorti-b2b/domain';
const Scope=createContext<Set<string>>(new Set());
const ScanTarget=createContext<BillQrTarget|undefined>(undefined);
const ActionStep=createContext<string|undefined>(undefined);
export function BillActionScope({target,snapshot,children,step}:{target?:BillQrTarget;snapshot:AppSnapshot;children:ReactNode;step?:string}){
 const ids=useMemo(()=>{if(!target)return new Set<string>();const result=new Set([target.orderId]);for(const o of [...snapshot.salesOrders,...snapshot.purchaseOrders])if(o.id===target.orderId||o.cartId===target.orderId)result.add(o.id);for(const t of snapshot.deliveryTasks)if(t.side===target.side&&[t.linkedOrderId,...t.linkedOrderIds||[]].some(id=>result.has(id))){result.add(t.id);if(t.consignmentId)result.add(t.consignmentId);}return result;},[target?.side,target?.orderId,snapshot.salesOrders,snapshot.purchaseOrders,snapshot.deliveryTasks]);
 return <Scope.Provider value={ids}><ScanTarget.Provider value={target}><ActionStep.Provider value={step}>{children}</ActionStep.Provider></ScanTarget.Provider></Scope.Provider>;
}
export function useScannedBillWork(id:string){return useContext(Scope).has(id);}

export function useScannedBillIds(){return useContext(Scope);}

export function useScannedBillStep(){return useContext(ActionStep);}

export function useScannedBillTarget(){return useContext(ScanTarget);}
