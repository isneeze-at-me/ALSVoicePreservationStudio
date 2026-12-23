import {wavHeader} from "../public/src/wav-export.js";
/** Run in a real browser on localhost. Synthetic data only; isolated DB.
 * See docs/RECORDING-STORAGE.md for instructions. */
import {openRecordingStore,newLocalId,LEASE_MS} from "../public/src/recording-storage.js";
export async function runStorageIntegration(){
 const name="alsvoice-storage-test-"+newLocalId();let now=1000;
 const options={name,clock:()=>now};
 const a=await openRecordingStore(options),b=await openRecordingStore(options);
 const check=(condition,message)=>{if(!condition)throw Error(message);};
 const rejects=async(fn,code)=>{try{await fn();}catch(e){check(e.code===code,"Expected "+code+", got "+e.code);return;}throw Error("Expected rejection "+code);};
 try{
  check(await a.probe(),"Probe failed");
  const {manifest,owner}=await a.begin({sampleRate:44100,gainDb:4});
  const id=manifest.id;
  await rejects(()=>b.begin({sampleRate:48000}),"busy");
  const chunk=new ArrayBuffer(8);new DataView(chunk).setInt16(0,123,true);
  await a.append(id,owner,0,chunk);
  await rejects(()=>a.append(id,owner,0,chunk),"sequence");
  check((await b.get(id)).frames===4,"Atomic frame count");
  check(new DataView((await b.readChunk(id,0)).pcm).getInt16(0,true)===123,"PCM round trip");
  a.close(); // Simulated interrupted writer, second connection remains.
  now+=LEASE_MS+1;
  await rejects(()=>b.begin({sampleRate:48000}),"recovery-required");
  const recovered=await b.recover();
  check(recovered.status==="interrupted"&&recovered.bytes===8,"Recovery preserved audio");
  await rejects(()=>b.append(id,owner,1,chunk),"lease");
  const next=await b.begin({sampleRate:48000});
  await b.append(next.manifest.id,next.owner,0,chunk);
  await b.finish(next.manifest.id,next.owner);
  check((await b.list()).length===2,"Both recordings retained");
  const recId=next.manifest.id,t1=newLocalId(),t2=newLocalId();
  const trim={version:5,sourceFrames:4,sampleRate:48000,startFrame:1,endFrame:3,leadingSilenceFrames:1,trailingSilenceFrames:1},other={...trim,startFrame:0,endFrame:4};
  check((await b.lockEdgeTrim(recId))===null,"No crop yet");
  check((await b.lockEdgeTrim(recId,trim)).startFrame===1,"First crop saved");
  const artifact={blob:new Blob(["synthetic transaction payload"],{type:"audio/mpeg"}),bitrate:192,frames:4,sampleRate:48000};
  await b.beginProcessing(recId,t1,{compression:true});await b.beginProcessing(recId,t2,{compression:false});
  check(await b.commitProcessed(recId,t1,artifact)===null,"Stale processing token must not commit");
  check(await b.getProcessedAudio(recId)===null,"Pending processing must not export old audio");
  check((await b.commitProcessed(recId,t2,artifact)).state==="ready","Processed audio committed");
  check((await b.getProcessedAudio(recId)).choices.compression===false,"Deselection persisted");
  const t3=newLocalId();await b.beginProcessing(recId,t3,{noise:true});
  check(await b.getProcessedAudio(recId)===null,"Superseded audio not available");
  await b.failProcessing(recId,t3);
  const c=await openRecordingStore(options);
  try{
   const fixed=await c.lockEdgeTrim(recId,other);
   check(fixed.startFrame===1&&fixed.endFrame===3,"Crop survived failure and reopening; cannot expand");
  }finally{c.close();}
  await b.beginProcessing(recId,t3,{noise:true});
  const updated={...artifact,blob:new Blob(["replacement"],{type:"audio/mpeg"}),inspection:{peakDb:-12,wave:[.25]},levels:{peaks:new Float32Array([.25]),windowFrames:2400,sampleRate:48000}};
  const pcmWav={blob:new Blob([wavHeader(48000,4),new Int16Array([10,20])],{type:"audio/wav"}),frames:2,sampleRate:48000};
  await b.commitProcessed(recId,t3,{...updated,pcmWav});
  const wav=await b.getProcessedWav(recId);check(wav.token===t3&&wav.frames===2&&wav.blob.size===48,"Exact processed PCM saved with current token");
  const cached=await b.getProcessedAudio(recId);check(await cached.blob.text()==="replacement","MP3 replaced");check(cached.inspection.peakDb===-12&&cached.levels.peaks[0]===.25,"Inspection and meter cache persisted");
  check((await b.lockEdgeTrim(recId)).endFrame===3,"Crop survived MP3 replacement without crop in the inspection");
  const legacy={sourceFrames:4,sampleRate:44100,startFrame:1,endFrame:3},oldToken=newLocalId();
  await b.beginProcessing(id,oldToken,{});
  await b.commitProcessed(id,oldToken,{...artifact,inspection:{edgeTrim:legacy}});
  await b.beginProcessing(id,newLocalId(),{compression:true});
  check(await b.lockEdgeTrim(id)===null,"Old crop cannot be reused");
  check((await b.lockEdgeTrim(id,{...legacy,version:5,startFrame:0,endFrame:4,leadingSilenceFrames:0,trailingSilenceFrames:0})).startFrame===0,"Corrected crop replaces obsolete inspection crop");
  await b.deleteRecording(recId);check(await b.getProcessedAudio(recId)===null,"Derived audio deleted with recording");check(await b.getProcessedWav(recId)===null,"Processed WAV deleted with recording");
  await rejects(()=>b.lockEdgeTrim(recId,trim),"invalid");
  return "Storage integration passed";
 }finally{a.close();b.close();await new Promise((resolve,reject)=>{const q=indexedDB.deleteDatabase(name);q.onsuccess=resolve;q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error("Test database blocked"));});}
}

