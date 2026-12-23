import {whisperCandidates} from "./whisper-models.js?v=1";
import {pcmWindows,mergeTranscription} from "./whisper-audio.js?v=1";
import {MAX_TRANSCRIPTION_LENGTH,needsTranscription} from "./recording-storage.js?v=whisper-backfill-1";
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const aborted=()=>new DOMException("Transcription paused","AbortError");
export function createTranscriptionQueue({getStore,canRun=()=>true,onProgress=()=>{},onRecord=()=>{},storage=globalThis.localStorage,makeWorker=()=>new Worker(new URL("./whisper-worker.js?v=1",import.meta.url),{type:"module"})}){
 let task=null,controller=null,blocked=false,suspendUntil=0;
 const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("alsvoice-transcription-v1"):null;channel?.unref?.();
 function stop(){controller?.abort();return task||Promise.resolve();}
 channel?.addEventListener("message",({data})=>{if(data==="capture"){suspendUntil=Date.now()+3000;void stop();}});
 function request(worker,data,signal,progress){
  return new Promise((resolve,reject)=>{
   if(signal.aborted){reject(aborted());return;}
   let timer;
   const cleanup=()=>{clearTimeout(timer);signal.removeEventListener("abort",cancel);worker.removeEventListener("message",message);worker.removeEventListener("error",error);};
   const fail=e=>{cleanup();reject(e);};
   const cancel=()=>fail(aborted()),error=e=>fail(Error(e.message||"Whisper worker failed."));
   const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>fail(Error("Whisper timed out.")),300000);};
   function message({data:m}){if(m.type==="progress"){arm();progress(m);return;}cleanup();if(m.type==="result")resolve(m);else reject(Error(m.message||"Whisper failed."));}
   signal.addEventListener("abort",cancel,{once:true});worker.addEventListener("message",message);worker.addEventListener("error",error);arm();
   try{worker.postMessage(data,data.pcm?[data.pcm]:[]);}catch(e){fail(e);}
  });
 }
 function terminate(session){session.worker?.terminate();session.worker=null;session.chosen=null;}
 async function process(store,record,owner,signal,session){
  let heartbeat;
  const progress=p=>onProgress(record.id,p);
  try{
   heartbeat=setInterval(async()=>{try{if(!await store.renewTranscription(record.id,owner)&&!signal.aborted)controller?.abort();}catch{if(!signal.aborted)controller?.abort();}},5000);
   let candidates=whisperCandidates(storage),output="";
   while(candidates.length){
    if(signal.aborted)throw aborted();
    let chosen=session.chosen;
    try{
     if(!session.worker)session.worker=makeWorker();
     if(!chosen){chosen=(await request(session.worker,{type:"initialize",candidates},signal,progress)).candidate;session.chosen=chosen;}
     output="";let segment=0;
     for await(const pcm of pcmWindows(store,record,{signal})){
      if(signal.aborted)throw aborted();
      progress({stage:"transcribing",model:chosen.model,segment:++segment});
      const result=await request(session.worker,{type:"audio",pcm:pcm.buffer,sampleRate:record.sampleRate},signal,progress);
      output=mergeTranscription(output,result.text);
      if(output.length>MAX_TRANSCRIPTION_LENGTH)throw Error("Transcription is too long.");
     }
     break;
    }catch(e){
     terminate(session);if(signal.aborted||!chosen)throw e;
     const i=candidates.findIndex(c=>c.model===chosen.model&&c.backend===chosen.backend);
     candidates=candidates.slice(i+1);if(!candidates.length)throw e;
    }
   }
   if(signal.aborted)throw aborted();
   const saved=await store.finishTranscription(record.id,owner,output);
   if(saved)onRecord(saved);
   progress({stage:saved?"complete":"paused"});
  }catch(e){
   if(!signal.aborted){try{const saved=await store.finishTranscription(record.id,owner,"",true);if(saved)onRecord(saved);}catch{}progress({stage:"failed"});}
   else progress({stage:"paused"});
  }finally{clearInterval(heartbeat);await store.releaseTranscription(owner).catch(()=>{});}
 }
 function run(){
  if(task||blocked||Date.now()<suspendUntil||!canRun())return task||Promise.resolve();
  const store=getStore();if(!store)return Promise.resolve();
  controller=new AbortController();const signal=controller.signal;
  // Reuse the loaded model across a batch, but stop it immediately on capture.
  const session={worker:null,chosen:null};
  const cancel=()=>terminate(session);signal.addEventListener("abort",cancel,{once:true});
  task=(async()=>{
   const rows=await store.list();
   for(const row of rows){
    if(signal.aborted||blocked||!canRun())break;
    if(!needsTranscription(row))continue;
    const claim=await store.claimTranscription(row.id);if(!claim)break;
    if(signal.aborted){await store.releaseTranscription(claim.owner);break;}
    await process(store,claim.record,claim.owner,signal,session);
   }
  })().catch(()=>{}).finally(()=>{signal.removeEventListener("abort",cancel);terminate(session);task=null;controller=null;});
  return task;
 }
 async function pauseForCapture(){
  blocked=true;channel?.postMessage("capture");await stop();
  const store=getStore();for(let i=0;store&&i<20;i++){if(!await store.transcriptionLease())return;await delay(100);}
 }
 function resume(){blocked=false;return run();}
 return {run,stop,pauseForCapture,resume};
}
export function transcriptionProgress(p){
 if(p.stage==="download")return "Downloading Whisper "+p.model+" model"+(p.progress===null?"…":" ("+p.progress+"%)");
 if(p.stage==="loading")return "Loading Whisper "+p.model+"…";
 if(p.stage==="transcribing"||p.stage==="ready")return "Transcribing locally with Whisper "+p.model+"…";
 if(p.stage==="complete")return "Transcription complete. Review in My Recordings.";
 if(p.stage==="failed")return "Transcription unavailable. Retry in My Recordings.";
 return "";
}
