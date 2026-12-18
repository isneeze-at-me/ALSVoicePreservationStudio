// Strict reader for Studio-created ZIP32 STORE archives. Never extracts to paths.
import {ZIP_LIMIT,ZIP_MAX_ENTRIES,ZIP_MAX_DIRECTORY,crc32,safePath} from "./zip-store.js?v=security-1";
const decoder=new TextDecoder("utf-8",{fatal:true});
const require=(condition,message="Invalid or unsupported ZIP archive.")=>{if(!condition)throw Error(message);};
const read=async(blob,start,end)=>new DataView(await blob.slice(start,end).arrayBuffer());
export async function readStudioZip(blob,{signal}={}){
 require(blob instanceof Blob&&blob.size>=22&&blob.size<=ZIP_LIMIT,"ZIP size is invalid or exceeds the Studio limit.");
 const end=await read(blob,blob.size-22,blob.size);
 require(end.getUint32(0,true)===0x06054b50&&end.getUint16(4,true)===0&&end.getUint16(6,true)===0&&end.getUint16(20,true)===0);
 const n=end.getUint16(10,true),length=end.getUint32(12,true),start=end.getUint32(16,true);
 require(n>0&&n<=ZIP_MAX_ENTRIES&&end.getUint16(8,true)===n&&start+length===blob.size-22&&length<=ZIP_MAX_DIRECTORY);
 const central=await read(blob,start,start+length),entries=new Map(),names=new Set();let cursor=0,offset=0;
 for(let i=0;i<n;i++){
  if(signal?.aborted)throw Error("Restore cancelled.");
  require(cursor+46<=length&&central.getUint32(cursor,true)===0x02014b50);
  const p=cursor,flags=central.getUint16(p+8,true),method=central.getUint16(p+10,true),crc=central.getUint32(p+16,true),size=central.getUint32(p+24,true),nameLength=central.getUint16(p+28,true);
  require(central.getUint16(p+4,true)===20&&central.getUint16(p+6,true)===20&&central.getUint16(p+36,true)===0&&central.getUint32(p+38,true)===0&&flags===0x800&&method===0&&central.getUint32(p+20,true)===size&&central.getUint16(p+30,true)===0&&central.getUint16(p+32,true)===0&&central.getUint16(p+34,true)===0&&central.getUint32(p+42,true)===offset&&nameLength>0&&nameLength<=240&&p+46+nameLength<=length);
  const name=decoder.decode(new Uint8Array(central.buffer,p+46,nameLength));
  require(safePath(name)&&!names.has(name.toLowerCase()),"Unsafe or duplicate ZIP path.");names.add(name.toLowerCase());
  require(offset+30+nameLength+size<=start);
  const local=await read(blob,offset,offset+30+nameLength);
  require(local.getUint32(0,true)===0x04034b50&&local.getUint16(4,true)===20&&local.getUint16(6,true)===flags&&local.getUint16(8,true)===0&&local.getUint32(14,true)===crc&&local.getUint32(18,true)===size&&local.getUint32(22,true)===size&&local.getUint16(26,true)===nameLength&&local.getUint16(28,true)===0&&decoder.decode(new Uint8Array(local.buffer,30,nameLength))===name);
  const data=blob.slice(offset+30+nameLength,offset+30+nameLength+size);
  require(crc32(new Uint8Array(await data.arrayBuffer()))===crc,"ZIP integrity check failed.");
  entries.set(name,data);offset+=30+nameLength+size;cursor+=46+nameLength;
 }
 require(offset===start&&cursor===length);return entries;
}

