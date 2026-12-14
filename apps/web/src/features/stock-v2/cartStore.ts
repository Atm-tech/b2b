import {freshEditor,type Editor} from './types';

export const cartModules=['Sales','Purchases'] as const;
export const cartLifetime=60*60*1000;
export const cartKey=(user:number,warehouse:string,module:string)=>'bconnect:production:cart:'+JSON.stringify([user,warehouse,module]);

type SavedCart={expiresAt:number;values:Record<string,string>};
function contents(editor:Editor){
 const draft=JSON.parse(editor.values.catalogDraft||'{}');
 if(!Array.isArray(draft.cartLines)||!draft.cartLines.length)return null;
 // Browsing, opening the cart and reloading must not extend its lifetime.
 const {cartLines,billTaxOverride,advancePayment,checkoutDate,collectorUsername}=draft;
 return JSON.stringify([editor.values.orderForm,cartLines,billTaxOverride,advancePayment,checkoutDate,collectorUsername||'']);
}
export function savedCart(key:string):SavedCart|null{
 const raw=localStorage.getItem(key);
 if(!raw)return null;
 try{
  const saved=JSON.parse(raw);
  if(Number.isFinite(saved.expiresAt)&&contents({...freshEditor(),values:saved.values}))return saved;
 }catch{/* Ignore invalid stored data. */}
 localStorage.removeItem(key);
 return null;
}
export function saveCart(user:number,warehouse:string,editor:Editor,now=Date.now()){
 if(!warehouse||!cartModules.some(m=>m===editor.module))return;
 const key=cartKey(user,warehouse,editor.module);
 const signature=contents(editor);
 if(!signature){localStorage.removeItem(key);return;}
 const previous=savedCart(key);
 const unchanged=previous&&signature===contents({...editor,values:previous.values});
 const expiresAt=unchanged?previous.expiresAt:now+cartLifetime;
 const {catalogDraft,orderForm,cartId}=editor.values;
 localStorage.setItem(key,JSON.stringify({expiresAt,values:{catalogDraft,orderForm,cartId}}));
}
export function restoreCarts(user:number,warehouse:string,base:Record<string,Editor>,now=Date.now()){
 const editors={...base};
 for(const module of cartModules){
  const saved=savedCart(cartKey(user,warehouse,module));
  if(saved&&saved.expiresAt>now)editors[module]={...freshEditor(),module,values:saved.values};
  else if(editors[module]?.values.catalogDraft&&contents(editors[module]))delete editors[module];
 }
 return editors;
}

export type CartResume={module:string;items:number;expiresAt:number;open:()=>void};
export function openCart(editor:Editor):Editor{
 const draft=JSON.parse(editor.values.catalogDraft);
 return {...editor,action:'',values:{...editor.values,catalogDraft:JSON.stringify({...draft,cartOpen:true,cartStep:'cart',flowStep:'catalog'})}};
}
