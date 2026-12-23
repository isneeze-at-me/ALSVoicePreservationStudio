// Standard ZIP32, stored (uncompressed), UTF-8 paths. No third-party code.
export const ZIP_LIMIT=96*1024*1024;
export const ZIP_MAX_ENTRIES=10010, ZIP_MAX_DIRECTORY=4*1024*1024, JSON_LIMIT=4*1024*1024;
const encoder=new TextEncoder();
const table=Uint32Array.from({length:256},(_,i)=>{for(let b=0;b<8;b++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0;});
export function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=(c>>>8)^table[(c^b)&255];return (c^0xffffffff)>>>0;}
export function safePath(path){return typeof path==="string"&&path.length<=240&&path.split("/").every(p=>/^[A-Za-z0-9_ .-]+$/.test(p)&&p!=="."&&p!==".."&&!p.endsWith(".")&&!p.endsWith(" ")&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p));}
export async function zipStore(entries,{limit=ZIP_LIMIT,signal}={}){
 const local=[],central=[],files=[],seen=new Set();let offset=0,csize=0;
 if(!entries.length||entries.length>ZIP_MAX_ENTRIES)throw Error("Invalid ZIP file count.");
 for(const {path,blob} of entries){
  if(signal?.aborted)throw Error("Backup cancelled.");
  if(!safePath(path)||seen.has(path.toLowerCase())||!(blob instanceof Blob))throw Error("Invalid or duplicate backup path.");
  seen.add(path.toLowerCase());const name=encoder.encode(path);
  if(csize+46+name.length>ZIP_MAX_DIRECTORY||offset+blob.size+30+name.length+csize+46+name.length+22>limit)throw Error("Backup part exceeds the size limit.");
  let crc=0xffffffff;
  for(let start=0;start<blob.size;start+=1024*1024){
   if(signal?.aborted)throw Error("Backup cancelled.");
   const bytes=new Uint8Array(await blob.slice(start,start+1024*1024).arrayBuffer());
   for(const byte of bytes)crc=(crc>>>8)^table[(crc^byte)&255];
  }
  crc=(crc^0xffffffff)>>>0;
  const a=new Uint8Array(30+name.length),av=new DataView(a.buffer);
  av.setUint32(0,0x04034b50,true);av.setUint16(4,20,true);av.setUint16(6,0x800,true);av.setUint16(12,33,true);av.setUint32(14,crc,true);av.setUint32(18,blob.size,true);av.setUint32(22,blob.size,true);av.setUint16(26,name.length,true);a.set(name,30);
  const b=new Uint8Array(46+name.length),bv=new DataView(b.buffer);
  bv.setUint32(0,0x02014b50,true);bv.setUint16(4,20,true);bv.setUint16(6,20,true);bv.setUint16(8,0x800,true);bv.setUint16(14,33,true);bv.setUint32(16,crc,true);bv.setUint32(20,blob.size,true);bv.setUint32(24,blob.size,true);bv.setUint16(28,name.length,true);bv.setUint32(42,offset,true);b.set(name,46);
  local.push(a,blob);central.push(b);offset+=a.length+blob.size;csize+=b.length;files.push(path);
 }
 const end=new Uint8Array(22),ev=new DataView(end.buffer);
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,csize,true);ev.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:"application/zip"});
}
export async function sha256(blob){const hash=await globalThis.crypto.subtle.digest("SHA-256",await blob.arrayBuffer());return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");}

