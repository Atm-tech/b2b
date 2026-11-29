import {Capacitor} from '@capacitor/core';
export const isNativeApp=()=>Capacitor.isNativePlatform();
export async function shareNativeFile(name:string,blob:Blob){
 const [{Filesystem,Directory},{Share}]=await Promise.all([import('@capacitor/filesystem'),import('@capacitor/share')]);
 const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let start=0;start<bytes.length;start+=8192)binary+=String.fromCharCode(...bytes.subarray(start,start+8192));
 const safe=name.replace(/[^a-zA-Z0-9._-]/g,'_');const path='exports/'+Date.now()+'-'+safe;
 const file=await Filesystem.writeFile({path,data:btoa(binary),directory:Directory.Cache,recursive:true});
 await Share.share({title:name,files:[file.uri],dialogTitle:'Save or share report'});
}
export async function currentDevicePosition(options:PositionOptions={}):Promise<{coords:{latitude:number;longitude:number}}>{
 if(isNativeApp()){const {Geolocation}=await import('@capacitor/geolocation');return Geolocation.getCurrentPosition({...options,timeout:options.timeout||15000});}
 return new Promise((resolve,reject)=>{if(!navigator.geolocation){reject(Error('Location is unavailable on this device.'));return;}navigator.geolocation.getCurrentPosition(resolve,reject,options);});
}
export async function initializeNativeRuntime(){if(!isNativeApp())return;
 const [{App},{StatusBar}]=await Promise.all([import('@capacitor/app'),import('@capacitor/status-bar')]);
 await StatusBar.setOverlaysWebView({overlay:false}).catch(()=>{});
 await App.addListener('backButton',({canGoBack})=>{const event=new window.CustomEvent('bconnect-native-back',{cancelable:true});window.dispatchEvent(event);if(event.defaultPrevented)return;if(canGoBack)window.history.back();else void App.minimizeApp();});
}
