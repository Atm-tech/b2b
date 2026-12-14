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

export type HeldCart={key:string;module:string;expiresAt:number;items:number;party:string;total:number};
export type CartActions={hold:(party:string)=>void;held:HeldCart[];resume:(cart:HeldCart)=>void;active:string[]};
export function heldKeys(activeKey:string){
 const keys:string[]=[];
 for(let i=0;i<localStorage.length;i++){
  const key=localStorage.key(i);
  if(key?.startsWith(activeKey+':held:'))keys.push(key);
 }
 return keys;
}
function partyName(cart:SavedCart){
 const form=JSON.parse(cart.values.orderForm||'{}');
 return JSON.parse(cart.values.catalogDraft).partySearch||form.shopId||form.supplierId||'Unassigned';
}
export function heldCarts(user:number,warehouse:string,now=Date.now()):HeldCart[]{
 const result:HeldCart[]=[];
 for(const module of cartModules){
  for(const key of heldKeys(cartKey(user,warehouse,module))){
   const cart=savedCart(key);
   if(!cart||cart.expiresAt<=now)continue;
   const lines=JSON.parse(cart.values.catalogDraft).cartLines;
   const total=lines.reduce((sum:number,line:Record<string,string>)=>sum+Number(line.taxableAmount||0)+Number(line.gstAmount||0)-Number(line.cdAmount||0)-Number(line.todAmount||0),0);
   result.push({key,module,expiresAt:cart.expiresAt,items:lines.length,party:cart.values.heldParty||partyName(cart),total:Math.max(0,total)});
  }
 }
 return result.sort((a,b)=>a.expiresAt-b.expiresAt);
}

// Write the destination first so a storage failure leaves the active order intact.
export function holdCart(activeKey:string,party:string,now=Date.now()){
 const active=savedCart(activeKey);
 if(!active||active.expiresAt<=now)throw Error('The active cart is empty or expired.');
 const key=activeKey+':held:'+crypto.randomUUID();
 localStorage.setItem(key,JSON.stringify({...active,values:{...active.values,heldParty:party||partyName(active)}}));
 localStorage.removeItem(activeKey);
 return key;
}
export function resumeHeld(user:number,warehouse:string,cart:HeldCart,now=Date.now()){
 const activeKey=cartKey(user,warehouse,cart.module);
 if(!cart.key.startsWith(activeKey+':held:'))throw Error('Cart belongs to a different workspace.');
 const target=savedCart(cart.key);
 if(!target||target.expiresAt<=now)throw Error('This cart expired or was already resumed.');
 const active=savedCart(activeKey);
 if(active&&active.expiresAt<=now)throw Error('The current cart has expired. Please reopen the workspace.');
 const next=openCart({...freshEditor(),module:cart.module,values:target.values});
 // Swap with the current cart without leaving two resumable copies of either order.
 const backup=active?activeKey+':held:'+crypto.randomUUID():null;
 if(backup)localStorage.setItem(backup,JSON.stringify(active));
 try{localStorage.setItem(activeKey,JSON.stringify({expiresAt:target.expiresAt,values:next.values}));}
 catch(error){if(backup)localStorage.removeItem(backup);throw error;}
 localStorage.removeItem(cart.key);
 return next;
}
