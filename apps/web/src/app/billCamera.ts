/** QR frames and uploaded images are decoded locally, including browsers without BarcodeDetector. */
export function billCameraError(error:unknown){
 const name=(error as {name?:string})?.name;
 if(name==='NotAllowedError'||name==='PermissionDeniedError')return 'Camera permission is blocked. Allow Camera for this website in browser settings, then tap Try camera again.';
 if(name==='NotFoundError'||name==='DevicesNotFoundError')return 'No camera was found. Connect a camera or scan from an image.';
 if(name==='NotReadableError'||name==='TrackStartError')return 'The camera is busy. Close other apps using it, then tap Try camera again.';
 return error instanceof Error?error.message:'Unable to start the camera. Tap Try camera again or scan from an image.';
}
export function startBillCamera(video:HTMLVideoElement,onCode:(value:string)=>boolean,onReady:()=>void,onError:(message:string)=>void){
 let stopped=false,stream:MediaStream|undefined,controls:{stop:()=>void}|undefined;
 const stop=()=>{if(stopped)return;stopped=true;controls?.stop();stream?.getTracks().forEach(t=>t.stop());if(stream&&video.srcObject===stream)video.srcObject=null;};
 void (async()=>{
  if(!window.isSecureContext)throw Error('Camera access requires HTTPS. Open the secure B CONNECT app link, then try again.');
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera access is unavailable in this browser view. Open the HTTPS app in Safari or Chrome, or scan from an image.');
  video.muted=true;video.autoplay=true;video.setAttribute('playsinline','true');
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
  if(stopped){stream.getTracks().forEach(t=>t.stop());return;}
  video.srcObject=stream;
  const {BrowserQRCodeReader}=await import('@zxing/browser');
  if(stopped)return;
  const reader=new BrowserQRCodeReader(undefined,{delayBetweenScanAttempts:200,delayBetweenScanSuccess:700,tryPlayVideoTimeout:10000});
  controls=await reader.decodeFromVideoElement(video,(result,_error,current)=>{if(stopped||!result)return;if(onCode(result.getText())){current.stop();stop();}});
  if(stopped)controls.stop();else onReady();
 })().catch(error=>{if(stopped)return;stop();onError(billCameraError(error));});
 return stop;
}
export async function decodeBillQrImage(file:File){
 const {BrowserQRCodeReader}=await import('@zxing/browser');
 const url=URL.createObjectURL(file);
 try{return (await new BrowserQRCodeReader().decodeFromImageUrl(url)).getText();}finally{URL.revokeObjectURL(url);}
}
