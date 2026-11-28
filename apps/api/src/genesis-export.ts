import * as XLSX from "xlsx";
import { deflateRawSync } from "node:zlib";
import type { GenesisDco } from "@aapoorti-b2b/domain";
export type GenesisExportProfile = "ginesys" | "detailed" | "summary" | "barcode";
type Row = (string | number)[];
const clean = (value: unknown) => String(value ?? "").replace(/[\t\r\n]/g," ");
const timestamp = (value:string) => new Date(value).toLocaleString("en-GB",{timeZone:"Asia/Kolkata",hour12:false})+" IST";
export function genesisExportRows(dcos:GenesisDco[], profile:GenesisExportProfile, headers:boolean):Row[] {
  const rows:Row[]=[];
  const titles:Record<GenesisExportProfile,string[]>={ginesys:["DCO Number","Barcode","Quantity","Market"],barcode:["Barcode","Quantity","Market"],summary:["Barcode","Article","Quantity","Amount","Market"],detailed:["DCO Number","Created at (IST)","Login ID","Prepared By","Market","Barcode","Article","Quantity","MRP","RSP","Amount"]};
  if(headers)rows.push(titles[profile]);
  const totals=new Map<string,{barcode:string;market:string;article:string;quantity:number;amount:number}>();
  for(const dco of dcos)for(const line of [...dco.lines].sort((a,b)=>a.article.localeCompare(b.article,"en",{sensitivity:"base",numeric:true}))){
    if(!Number.isSafeInteger(line.quantity)||line.quantity<=0||line.barcode.includes("."))throw Error(`DCO ${dco.number} has a legacy decimal barcode or quantity. Review it before exporting; values will not be rounded.`);
    if(profile==="ginesys")rows.push([dco.number,line.barcode,line.quantity,dco.destination]);
    else if(profile==="barcode")rows.push([line.barcode,line.quantity,dco.destination]);
    else if(profile==="detailed")rows.push([dco.number,timestamp(dco.createdAt),dco.createdByUsername||String(dco.createdById),dco.createdBy,dco.destination,line.barcode,line.article,line.quantity,line.mrp,line.rsp,line.amount]);
    else {const key=JSON.stringify([dco.destination,line.barcode]);const before=totals.get(key)||{barcode:line.barcode,market:dco.destination,article:line.article,quantity:0,amount:0};before.quantity+=line.quantity;before.amount=Math.round((before.amount+line.amount)*100)/100;totals.set(key,before);}
  }
  if(profile==="summary")for(const [,item] of [...totals.entries()].sort((a,b)=>a[1].market.localeCompare(b[1].market)||a[1].article.localeCompare(b[1].article,"en",{sensitivity:"base",numeric:true})))rows.push([item.barcode,item.article,item.quantity,item.amount,item.market]);
  return rows;
}
export function genesisExportFile(dcos:GenesisDco[], profile:GenesisExportProfile, format:"txt"|"xlsx", headers:boolean):Buffer {
  const rows=genesisExportRows(dcos,profile,headers);
  const amountColumns=profile==="summary"?[3]:profile==="detailed"?[8,9,10]:[];
  if(format==="txt")return Buffer.from(rows.map((row,index)=>row.map((value,column)=>typeof value==="number"&&amountColumns.includes(column)&&(!headers||index>0)?value.toFixed(2):clean(value)).join("\t")).join("\r\n")+"\r\n","utf8");
  const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols']=(rows[0]||[]).map((_,column)=>({wch:profile==="detailed"&&column===6?42:column===0&&profile!=="summary"&&profile!=="barcode"?30:20}));
  for(let row=headers?1:0;row<rows.length;row++)for(let column=0;column<rows[row].length;column++){
    const cell=sheet[XLSX.utils.encode_cell({r:row,c:column})];
    if(cell)cell.z=typeof rows[row][column]==="number"?(amountColumns.includes(column)?"0.00":"0"):"@";
  }
  XLSX.utils.book_append_sheet(book,sheet,profile==="summary"?"Cumulative quantities":"DCOs");
  return XLSX.write(book,{type:"buffer",bookType:"xlsx"});
}
// Small standard ZIP writer, avoiding an additional backend dependency.
const crcTable=Array.from({length:256},(_,value)=>{for(let bit=0;bit<8;bit++)value=(value&1)?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
function crc32(data:Buffer){let crc=0xffffffff;for(const value of data)crc=crcTable[(crc^value)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
export function genesisZip(files:{name:string;bytes:Buffer}[]):Buffer {
  const local:Buffer[]=[],central:Buffer[]=[];let offset=0;
  const at=new Date(Date.now()+330*60_000),dosDate=((at.getUTCFullYear()-1980)<<9)|((at.getUTCMonth()+1)<<5)|at.getUTCDate(),dosTime=(at.getUTCHours()<<11)|(at.getUTCMinutes()<<5)|(at.getUTCSeconds()>>1);
  for(const file of files){
    const name=Buffer.from(file.name,"utf8"),compressed=deflateRawSync(file.bytes),crc=crc32(file.bytes);
    const header=Buffer.alloc(30);header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(0x800,6);header.writeUInt16LE(8,8);header.writeUInt16LE(33,12);header.writeUInt32LE(crc,14);header.writeUInt32LE(compressed.length,18);header.writeUInt32LE(file.bytes.length,22);header.writeUInt16LE(name.length,26);
    const directory=Buffer.alloc(46);directory.writeUInt32LE(0x02014b50);directory.writeUInt16LE(20,4);directory.writeUInt16LE(20,6);directory.writeUInt16LE(0x800,8);directory.writeUInt16LE(8,10);directory.writeUInt16LE(33,14);directory.writeUInt32LE(crc,16);directory.writeUInt32LE(compressed.length,20);directory.writeUInt32LE(file.bytes.length,24);directory.writeUInt16LE(name.length,28);directory.writeUInt32LE(offset,42);
    header.writeUInt16LE(dosTime,10);header.writeUInt16LE(dosDate,12);directory.writeUInt16LE(dosTime,12);directory.writeUInt16LE(dosDate,14);
    local.push(header,name,compressed);central.push(directory,name);offset+=header.length+name.length+compressed.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,directory,end]);
}
