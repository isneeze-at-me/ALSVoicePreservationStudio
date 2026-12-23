/** Standard RIFF PCM WAV export from committed original chunks.
 * No resampling or gain. Read each bounded chunk separately, then assemble
 * a Blob without creating a second contiguous PCM buffer. A conservative
 * per-file budget protects mobile memory; large recordings need segmentation.
 */
export const WAV_MAX_DATA=64*1024*1024;
const ensure=(ok,message)=>{if(!ok)throw Error(message);};
export function wavHeader(sampleRate,bytes){
 ensure(Number.isInteger(sampleRate)&&sampleRate>=8000&&sampleRate<=192000,"Invalid sample rate.");
 ensure(Number.isSafeInteger(bytes)&&bytes>=0&&bytes%2===0&&bytes<=0xffffffff-36,"Invalid WAV length.");
 const b=new ArrayBuffer(44),v=new DataView(b);
 const text=(offset,s)=>{for(let i=0;i<s.length;i++)v.setUint8(offset+i,s.charCodeAt(i));};
 text(0,"RIFF");v.setUint32(4,36+bytes,true);text(8,"WAVE");text(12,"fmt ");
 v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
 v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*2,true);
 v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,"data");v.setUint32(40,bytes,true);
 return b;
}
export function validateWavManifest(m){
 ensure(m&&["completed","interrupted"].includes(m.status),"Finish or recover recording first.");
 ensure(m.channels===1&&m.bitDepth===16&&m.encoding==="pcm-s16le","Unsupported original format.");
 ensure(Number.isSafeInteger(m.frames)&&m.frames>0&&m.frames*2===m.bytes,"Invalid recording length.");
 ensure(Number.isSafeInteger(m.chunkCount)&&m.chunkCount>0&&m.chunkCount<=m.frames,"Invalid chunk count.");
 wavHeader(m.sampleRate,0);
 return m;
}
export async function buildOriginalWav(store,id,{signal,onProgress=()=>{},startChunk=0,endChunk,maxData=WAV_MAX_DATA}={}){
 const check=()=>{if(signal?.aborted)throw Error("Export cancelled.");};
 check();const m=validateWavManifest(await store.get(id));
 const end=endChunk??m.chunkCount;
 ensure(Number.isInteger(startChunk)&&Number.isInteger(end)&&startChunk>=0&&end>startChunk&&end<=m.chunkCount,"Invalid export range.");
 if(startChunk===0&&end===m.chunkCount)ensure(m.bytes<=maxData,"Recording exceeds the single-file memory budget. Export smaller parts.");
 const parts=[];let bytes=0,frames=0;
 for(let sequence=startChunk;sequence<end;sequence++){
  check();const c=await store.readChunk(id,sequence);check();
  ensure(c&&c.recordingId===id&&c.sequence===sequence&&c.pcm instanceof ArrayBuffer&&c.pcm.byteLength>0&&c.pcm.byteLength<=1024*1024&&c.pcm.byteLength===c.frames*2&&Number.isSafeInteger(c.frames),"Missing or invalid original audio chunk.");
  bytes+=c.pcm.byteLength;frames+=c.frames;
  ensure(bytes<=maxData,"Export part exceeds memory budget. Choose a smaller range.");
  parts.push(new Blob([c.pcm]));onProgress(sequence-startChunk+1,end-startChunk);
 }
 if(startChunk===0&&end===m.chunkCount)ensure(bytes===m.bytes&&frames===m.frames,"Original audio length mismatch.");
 check();return {blob:new Blob([wavHeader(m.sampleRate,bytes),...parts],{type:"audio/wav"}),sampleRate:m.sampleRate,frames,bytes,startChunk,endChunk:end};
}
/** Plan bounded, contiguous export parts by actual chunk sizes; no source changes.
 * Read one chunk at a time. Caller exports parts individually, not all in RAM.
 */
export async function planWavParts(store,id,{signal}={}){
 const m=validateWavManifest(await store.get(id)),parts=[];let start=0,bytes=0,total=0;
 for(let seq=0;seq<m.chunkCount;seq++){
  if(signal?.aborted)throw Error("Export cancelled.");
  const c=await store.readChunk(id,seq),size=c?.pcm?.byteLength;
  ensure(c?.recordingId===id&&c.sequence===seq&&c.pcm instanceof ArrayBuffer&&Number.isSafeInteger(c.frames)&&size>0&&size<=1024*1024&&size===c.frames*2,"Missing or invalid original audio chunk.");
  if(bytes+size>WAV_MAX_DATA){parts.push({startChunk:start,endChunk:seq,bytes});start=seq;bytes=0;}
  bytes+=size;total+=size;
 }
 ensure(total===m.bytes,"Original audio length mismatch.");
 parts.push({startChunk:start,endChunk:m.chunkCount,bytes});return parts;
}
export function wavFilename(title,id,part){
 const safe=String(title||"Recording").replace(/[^a-zA-Z0-9 _-]/g,"_").trim().slice(0,80)||"Recording";
 const suffix=String(id||"").replace(/[^a-f0-9]/gi,"").slice(0,8)||"audio";
 return safe+"_"+suffix+(Number.isInteger(part)&&part>0?"_part_"+part:"")+".wav";
}
/** Device filenames match library titles, except characters forbidden by
 * common filesystems. Keep the old ID-based helper for ZIPs and legacy lookup. */
export function deviceRecordingTitle(value,{maxLength=160,maxBytes=230}={}){
 let title=String(value||"Recording").replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,"-").trim().replace(/[. ]+$/g,"").replace(/(?:\.wav)+$/i,"").replace(/[. ]+$/g,"");
 if(/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(title))title="_"+title;
 let result="",bytes=0;const encoder=new TextEncoder();
 for(const char of title){const n=encoder.encode(char).length;if(result.length+char.length>maxLength||bytes+n>maxBytes)break;result+=char;bytes+=n;}
 return result.replace(/[. ]+$/g,"")||"Recording";
}
export function deviceWavFilename(title,part){
 const suffix=Number.isInteger(part)&&part>0?"_part_"+part:"";
 return deviceRecordingTitle(title,{maxLength:160-suffix.length,maxBytes:230-suffix.length})+suffix+".wav";
}
export function defaultRecordingTitle(date=new Date()){
 const pad=n=>String(n).padStart(2,"0");
 return "Recording "+date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate())+" "+pad(date.getHours())+"-"+pad(date.getMinutes())+"-"+pad(date.getSeconds());
}
/** Own exactly one local object URL. Detach media before revocation.
 * Use a real download anchor; do not claim the OS saved a file.
 */
export function createWavPreview(audio,download,urls=globalThis.URL){
 let url=null;
 function clear(){audio.pause();audio.removeAttribute("src");audio.load();download.removeAttribute("href");download.removeAttribute("download");download.hidden=true;if(url)urls.revokeObjectURL(url);url=null;}
 return {clear,load(blob,filename){clear();url=urls.createObjectURL(blob);audio.src=url;download.href=url;download.download=filename;download.hidden=false;}};
}


