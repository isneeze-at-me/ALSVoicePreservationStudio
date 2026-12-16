import {temporaryCaptureStore} from "./capture-diagnostics.js";
import {buildOriginalWav,planWavParts,wavHeader,wavFilename} from "./wav-export.js";
import {syntheticPCM,sameBytes} from "./storage-diagnostics.js";
export const WAV_CHECKS=[["source","Original PCM storage"],["header","WAV format and header"],["integrity","Exact audio integrity"],["parts","Export part planning"],["cleanup","Temporary database cleanup"],["playback","Browser playback"],["download","Download verification"]];
const ensure=(condition,message)=>{if(!condition)throw Error(message);};
export async function runWavDiagnostics(report,{environment=globalThis,signal}={}){
 let temp=null,result=null;const done=new Set();
 const emit=(k,s,d)=>{done.add(k);report(k,s,d);};
 const step=async(k,fn)=>{emit(k,"running","Testing…");try{if(signal?.aborted)throw Error("Cancelled.");const detail=await fn();emit(k,"pass",detail);return true;}catch(e){emit(k,"fail",e.message||"Test failed.");return false;}};
 try{
  let id,first,second;
  if(!await step("source",async()=>{
   temp=temporaryCaptureStore(environment);
   const session=await temp.store.begin({title:"WAV diagnostic",sampleRate:48000,gainDb:6});id=session.manifest.id;
   first=syntheticPCM(48000);second=syntheticPCM(48000);
   await temp.store.append(id,session.owner,0,first);await temp.store.append(id,session.owner,1,second);await temp.store.finish(id,session.owner);
   return "Two seconds of synthetic original PCM saved.";
  }))return null;
  if(!await step("header",async()=>{
   result=await buildOriginalWav(temp.store,id,{signal});const raw=await result.blob.slice(0,44).arrayBuffer(),v=new DataView(raw);
   ensure(sameBytes(raw,wavHeader(48000,192000))&&v.getUint32(4,true)===192036&&v.getUint16(20,true)===1&&v.getUint16(22,true)===1&&v.getUint32(24,true)===48000&&v.getUint16(34,true)===16&&v.getUint32(40,true)===192000&&result.blob.size===192044,"Invalid WAV header or size.");
   return "Standard 48 kHz, 16-bit mono RIFF/WAVE file.";
  }))return null;
  if(!await step("integrity",async()=>{
   ensure(sameBytes(await result.blob.slice(44,96044).arrayBuffer(),first)&&sameBytes(await result.blob.slice(96044).arrayBuffer(),second),"Export altered original PCM.");
   return "Every original sample matches; stored gain was not applied.";
  }))return null;
  if(!await step("parts",async()=>{
   const parts=await planWavParts(temp.store,id,{signal});
   ensure(parts.length===1&&parts[0].bytes===192000,"Incorrect part plan.");
   const part=await buildOriginalWav(temp.store,id,{startChunk:1,endChunk:2,signal});
   ensure(part.blob.size===96044&&sameBytes(await part.blob.slice(44).arrayBuffer(),second),"Incorrect partial WAV.");
   return "Contiguous part export preserves exact samples.";
  }))return null;
 }finally{
  if(temp){emit("cleanup","running","Removing test database…");try{await temp.cleanup();emit("cleanup","pass","Temporary database deleted.");}catch(e){emit("cleanup","fail",e.message||"Cleanup failed.");result=null;}}
  for(const [key] of WAV_CHECKS.slice(0,5))if(!done.has(key))emit(key,"skip","Not run.");
 }
 return result?{...result,filename:wavFilename("WAV diagnostic","")}:null;
}
