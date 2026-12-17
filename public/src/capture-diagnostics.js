/** Temporary real-microphone diagnostic. No user library access or uploads.
 * The caller invokes runCaptureDiagnostics directly from a user gesture.
 */
import {createPCMRecorder} from "./pcm-recorder.js";
import {openRecordingStore,newLocalId,DATABASE_NAME} from "./recording-storage.js";
import {pcmMetrics} from "./pcm-format.js";
export const CAPTURE_CHECKS=[
 ["setup","Microphone and PCM engine"],["capture","Audio capture"],["save","Incremental saving"],
 ["pause","Pause recording"],["resume","Resume recording"],["stop","Stop and final save"],
 ["integrity","Stored audio integrity"],["cleanup","Temporary audio cleanup"]
];
const ensure=(condition,message)=>{if(!condition)throw Error(message);};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/** Lazy store preserves browser user activation: opening IDB never delays
 * AudioContext.resume or microphone permission. Only isolated names allowed. */
export function temporaryCaptureStore(env=globalThis){
 const name="alsvoice-capture-diagnostic-"+newLocalId(env.crypto);
 ensure(name!==DATABASE_NAME,"Unsafe diagnostic database name.");
 let pending=null,closed=false;
 function connection(){
  if(closed)return Promise.reject(Error("Diagnostic store closed."));
  if(!pending)pending=openRecordingStore({indexedDB:env.indexedDB,crypto:env.crypto,name});
  return pending;
 }
 const store={};
 for(const method of ["probe","begin","append","heartbeat","finish","get","readChunk","list","captureState"]){
  store[method]=(...args)=>connection().then(db=>db[method](...args));
 }
 return {store,async cleanup(){
  closed=true;
  if(pending)try{(await pending).close();}catch{}
  if(!pending)return;
  ensure(name.startsWith("alsvoice-capture-diagnostic-")&&name!==DATABASE_NAME,"Unsafe cleanup refused.");
  await new Promise((resolve,reject)=>{
   const req=env.indexedDB.deleteDatabase(name);
   req.onsuccess=resolve;req.onerror=()=>reject(req.error);
   req.onblocked=()=>reject(Error("Temporary audio cleanup blocked. Close this page."));
  });
 }};
}
export async function runCaptureDiagnostics(report,{environment=globalThis,signal,onPrompt=()=>{}}={}){
 const results=new Map();let temp=null,recorder=null,manifest=null,progress=0,maxPeak=0;
 const emit=(key,state,detail)=>{results.set(key,state);report(key,state,detail);};
 const checkAbort=()=>{if(signal?.aborted)throw Error("Test cancelled.");};
 const step=async(key,fn)=>{
  emit(key,"running","Testing…");
  try{checkAbort();const detail=await fn();checkAbort();emit(key,"pass",detail);return true;}
  catch(e){emit(key,"fail",e?.message||"Test failed.");return false;}
 };
 const abort=()=>recorder?.dispose();
 signal?.addEventListener("abort",abort,{once:true});
 // Wait for actual committed frames, not just wall-clock recording duration.
 const waitFrames=async(target)=>{
  const deadline=Date.now()+10000;
  while((recorder.manifest?.frames||0)<target){
   checkAbort();ensure(recorder.state==="recording","Recording interrupted.");
   ensure(Date.now()<deadline,"No new saved audio arrived in time.");await delay(100);
  }
 };
 try{
  if(!await step("setup",async()=>{
   ensure(environment.isSecureContext&&environment.indexedDB&&environment.crypto?.getRandomValues,"Secure browser storage unavailable.");
   temp=temporaryCaptureStore(environment);
   recorder=createPCMRecorder({environment,store:temp.store,onProgress:p=>{progress++;maxPeak=Math.max(maxPeak,p.peak);}});
   onPrompt("Allow microphone access if requested. Speak naturally when recording begins.");
   // No await before start: Safari requires the original user gesture.
   manifest=await recorder.start({title:"Temporary microphone diagnostic"});
   ensure(manifest.sampleRate>=8000&&manifest.bitDepth===16&&manifest.channels===1,"Unexpected PCM format.");
   return "Microphone opened; "+manifest.sampleRate.toLocaleString()+" Hz, 16-bit mono PCM.";
  }))return results;
  const rate=manifest.sampleRate;
  if(!await step("capture",async()=>{
   onPrompt("Recording now. Say a few words naturally.");
   await waitFrames(rate*2);
   ensure(recorder.manifest.frames>=rate*2,"Audio frames missing.");
   return "At least two seconds of real microphone PCM captured.";
  }))return results;
  if(!await step("save",async()=>{
   const saved=await temp.store.get(manifest.id);
   ensure(progress>=2&&saved.chunkCount>=2&&saved.frames>=rate*2,"Incremental commits missing.");
   return "Multiple chunks saved before stopping.";
  }))return results;
  let pausedFrames=0;
  if(!await step("pause",async()=>{
   await recorder.pause();pausedFrames=recorder.manifest.frames;
   onPrompt("Paused briefly. Rest comfortably.");
   await delay(1500);checkAbort();
   ensure(recorder.state==="paused"&&(await temp.store.get(manifest.id)).frames===pausedFrames,"Audio was saved during pause.");
   return "Pause flushed pending audio and excluded paused time.";
  }))return results;
  if(!await step("resume",async()=>{
   await recorder.resume();onPrompt("Recording again. Say a few more words if comfortable.");
   await waitFrames(pausedFrames+rate*2);
   return "Recording resumed and new PCM chunks committed.";
  }))return results;
  if(!await step("stop",async()=>{
   manifest=await recorder.stop();
   ensure(manifest.status==="completed"&&recorder.state==="completed","Recording did not finalize.");
   ensure(await temp.store.captureState()===null,"Capture lock was not released.");
   return "Final chunk saved; microphone released and recording finalized.";
  }))return results;
  await step("integrity",async()=>{
   let frames=0,bytes=0,peak=0;
   for(let seq=0;seq<manifest.chunkCount;seq++){
    checkAbort();const chunk=await temp.store.readChunk(manifest.id,seq);
    ensure(chunk?.sequence===seq&&chunk.pcm instanceof ArrayBuffer&&chunk.pcm.byteLength===chunk.frames*2,"Invalid stored PCM chunk.");
    const stats=pcmMetrics(chunk.pcm);frames+=stats.frames;bytes+=chunk.pcm.byteLength;peak=Math.max(peak,stats.peak);
   }
   ensure(frames===manifest.frames&&bytes===manifest.bytes&&frames>0,"Audio counters do not match saved data.");
   ensure(Math.abs(peak-maxPeak)<1e-9,"Saved audio peak differs from captured data.");
   return (frames/rate).toFixed(2)+" seconds verified; "+manifest.chunkCount+" sequential chunks. "+(peak===0?"Signal was silent; repeat while speaking to check audible input.":"Nonzero microphone signal detected.");
  });
 }finally{
  signal?.removeEventListener("abort",abort);recorder?.dispose();
  // Do not rely on browser unload to complete deletion; normal completion and
  // cancellation await cleanup. A hard crash may leave isolated test data.
  for(const [key] of CAPTURE_CHECKS)if(!results.has(key)&&key!=="cleanup")emit(key,"skip","Previous test did not complete.");
  if(temp){
   emit("cleanup","running","Deleting temporary audio…");
   try{await temp.cleanup();emit("cleanup","pass","Temporary database deleted. Real recordings untouched.");}
   catch(e){emit("cleanup","fail",e?.message||"Cleanup could not be confirmed.");}
  }else emit("cleanup","skip","No temporary database created.");
 }
 return results;
}
