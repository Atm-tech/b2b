(function(){
 let port=null,busy=false;
 function raster(canvas){
  const width=canvas.width,height=canvas.height,stride=Math.ceil(width/8),rgba=canvas.getContext('2d').getImageData(0,0,width,height).data,parts=[new Uint8Array([27,64,27,97,0])];
  for(let top=0;top<height;top+=24){const rows=Math.min(24,height-top),bytes=new Uint8Array(8+stride*rows);bytes.set([29,118,48,0,stride&255,stride>>8,rows,0]);
   for(let y=0;y<rows;y++)for(let x=0;x<width;x++){const i=((top+y)*width+x)*4;if(rgba[i+3]>127&&rgba[i]*.299+rgba[i+1]*.587+rgba[i+2]*.114<160)bytes[8+y*stride+(x>>3)]|=128>>(x&7)}parts.push(bytes)
  }
  parts.push(new Uint8Array([10,10,10]));const result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){result.set(p,offset);offset+=p.length}return result;
 }
 async function receiptCanvas(bill){
  if(!bill?.id||!Array.isArray(bill.lines)||!bill.lines.length)throw Error('Open a saved bill first');
  if(bill.lines.length>300)throw Error('Use system printing for bills over 300 lines');
  await document.fonts.ready;
  const canvas=document.createElement('canvas');canvas.width=384;canvas.height=20000;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,384,20000);ctx.fillStyle='black';ctx.textBaseline='top';let y=12;
  const price=value=>'Rs. '+Number(value).toFixed(2);
  function text(value,{size=19,bold=false,center=false}={}){ctx.font=`${bold?'700':'400'} ${size}px Arial, sans-serif`;let line='';for(const char of String(value??'')){if(char==='\n'||ctx.measureText(line+char).width>354){draw(line);line=char==='\n'?'':char}else line+=char}draw(line);function draw(s){if(y+size+7>19700)throw Error('Receipt is too long; use system printing');ctx.fillText(s,center?(384-ctx.measureText(s).width)/2:14,y);y+=size+7}}
  function rule(){y+=5;ctx.fillRect(14,y,356,1);y+=12}
  text('AAPOORTI',{size:29,bold:true,center:true});text('Exhibition sale receipt',{size:17,center:true});text(bill.number,{bold:true,center:true});text(new Date(bill.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),{size:16,center:true});rule();
  text('Counter: '+bill.terminal,{size:17});text('Cashier: '+bill.cashier,{size:17});text('Customer: '+(bill.customer?.name||'Walk-in'),{size:17});if(bill.customer?.phone)text('Mobile: '+bill.customer.phone,{size:17});rule();
  for(const line of bill.lines){text(line.name,{bold:true});text(`${line.qty} x ${price(line.unitPrice)} = ${price(line.total)}`,{size:18});if(line.promotions?.length)text(line.promotions.join(' + '),{size:16});y+=6}
  rule();text('TOTAL  '+price(bill.total),{size:25,bold:true});for(const payment of bill.payments)text(payment.method+': '+price(payment.amount),{size:18});rule();
  const qr=document.createElement('canvas');await ReceiptQR.toCanvas(qr,'AAPOORTI:BILL:'+bill.id,{width:180,margin:3,errorCorrectionLevel:'M'});ctx.drawImage(qr,102,y,180,180);y+=185;text('Scan to find this bill',{size:16,center:true});text('Thank you for shopping with us.',{size:17,center:true});y+=14;
  const output=document.createElement('canvas');output.width=384;output.height=y;output.getContext('2d').drawImage(canvas,0,0);return output;
 }
 async function printBill(bill,{choose=false,onProgress=()=>{}}={}){
  if(window.AapoortiNative){const requestId=crypto.randomUUID();onProgress('Preparing receipt for in-app printer...');const link=await androidPrintLink(bill),payload=new URL(link.split('#Intent')[0]).searchParams.get('data');return new Promise((resolve,reject)=>{let timer;const listener=event=>{if(event.detail?.requestId!==requestId)return;onProgress(event.detail.message);if(event.detail.status==='progress')return;window.removeEventListener('aapoorti-native-print',listener);clearTimeout(timer);if(event.detail.status==='sent')resolve({native:true});else reject(Error(event.detail.message))};window.addEventListener('aapoorti-native-print',listener);timer=setTimeout(()=>{window.removeEventListener('aapoorti-native-print',listener);reject(Error('Printer did not respond. Check the printer before retrying.'))},120000);try{AapoortiNative.printReceipt(payload,String(bill.number),requestId)}catch(e){window.removeEventListener('aapoorti-native-print',listener);clearTimeout(timer);reject(e)}})}if(busy)throw Error('A print job is already being sent');if(!('serial' in navigator))throw Error('This browser does not expose printer connections. On Android, open in updated Chrome (138 or newer) and pair PSF588 in phone Bluetooth settings. You can also save the receipt image below.');busy=true;let writer=null,sent=0;
  try{
   if(!port||choose){onProgress(/Android/i.test(navigator.userAgent)?'Select PSF588 paired with this phone':'Select PSF588 (outgoing COM7 on the configured Windows PC)');port=await navigator.serial.requestPort()}
   onProgress('Preparing 58 mm receipt...');const canvas=await receiptCanvas(bill),bytes=raster(canvas);
   await port.open({baudRate:9600,dataBits:8,stopBits:1,parity:'none',flowControl:'none',bufferSize:4096});writer=port.writable.getWriter();
   for(let offset=0;offset<bytes.length;offset+=256){const chunk=bytes.slice(offset,offset+256);await writer.write(chunk);sent+=chunk.length;onProgress('Sending receipt '+Math.round(sent/bytes.length*100)+'%');await new Promise(resolve=>setTimeout(resolve,25))}
   writer.releaseLock();writer=null;await port.close();onProgress('Sent to PSF588. Check the paper output.');return {bytes:sent};
  }catch(e){if(e.name==='NotFoundError')throw Error('Printer selection cancelled or no compatible printer selected. If the list is empty: pair PSF588 in THIS phone/computer Bluetooth settings, disconnect it from other devices, then retry in updated Chrome. COM7 is only the Windows connection.');if(sent)throw Error('Connection interrupted after sending part of the bill. Check the paper before retrying to avoid a duplicate.');port=null;throw e}
  finally{if(writer)writer.releaseLock();if(port?.writable)try{await port.close()}catch{}busy=false}
 }
 function connectionHelp(){const android=/Android/i.test(navigator.userAgent),ios=/iPhone|iPad|iPod/i.test(navigator.userAgent);if(ios)return 'This browser cannot use this direct printer connection. Save/share the receipt image to a compatible printing app, or print from the Windows counter.';if(!('serial' in navigator))return 'Printer connections are unavailable in this browser. On Android use updated Chrome (138+), outside an in-app browser. Save/share receipt is available below.';return android?'Pair PSF588 in this phone?s Bluetooth settings first. Disconnect the laptop/other phone, then select PSF588. No COM7 port is needed on Android.':'Pair PSF588 with this computer, then select its outgoing Bluetooth port (COM7 on the configured counter).'}
 async function receiptFile(bill){const canvas=await receiptCanvas(bill);const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('Could not create receipt image')),'image/png'));return new File([blob],String(bill.number).replace(/[^a-zA-Z0-9_-]/g,'-')+'.png',{type:'image/png'})}
 async function saveReceipt(bill){const file=await receiptFile(bill),url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
 async function shareReceipt(bill){const file=await receiptFile(bill);if(navigator.canShare?.({files:[file]}))return navigator.share({files:[file],title:'Receipt '+bill.number});return saveReceipt(bill)}
 async function androidPrintLink(bill){const bytes=raster(await receiptCanvas(bill));if(bytes.length>260000)throw Error('Receipt is too long for the Android helper; use system printing.');let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));const encoded=btoa(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');return 'intent://receipt?data='+encoded+'&bill='+encodeURIComponent(bill.number)+'#Intent;scheme=aapoorti-print;package=com.aapoorti.printhelper;end'}
 window.ThermalPrinter={printBill,receiptCanvas,raster,connectionHelp,saveReceipt,shareReceipt,androidPrintLink};
})();
