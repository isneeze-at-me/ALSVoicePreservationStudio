import {parseCategories} from "./categories.js?v=2";
import {verifiedWavState,saveFingerprint,recordingStatus} from "./recording-status.js?v=save-all-1";
import {deviceRecordingTitle} from "./wav-export.js?v=clean-wav-name-1";
import {processingChoices,MP3_BITRATE,MP3_RATES} from "./processed-audio.js?v=preserve-pauses-1";
import {currentEdgeTrim,EDGE_TRIM_VERSION} from "./edge-trim.js?v=5";
import {applyBackupProgress} from "./backup-history.js";
/**
 * Local recording store, schema v2. IndexedDB is the common denominator across
 * supported browsers; no OPFS, Web Locks, filesystem permissions or network.
 * PCM chunks and manifest counters commit atomically. All transaction requests
 * are queued from IDB callbacks (no asynchronous gaps inside transactions).
 */
export const DATABASE_NAME="alsvoice-recordings";
export const SCHEMA_VERSION=2;
export const LEASE_MS=30000;
export const MAX_CHUNK_BYTES=1024*1024;
export const MAX_TRANSCRIPTION_LENGTH=100000;
// Legacy recordings have no transcriptionState. Include only saved audio
// with no text; never requeue manually cleared, failed, or completed jobs.
export function needsTranscription(m){
 return Boolean(m&&["completed","interrupted"].includes(m.status)&&m.frames>0&&
  (m.transcription==null||m.transcription==="")&&
  (m.transcriptionState==null||m.transcriptionState==="pending"));
}
const LOCK="capture",RESTORE="restore-stage",TRANSCRIPTION="transcription-work",RESTORE_MS=5*60*1000;
const validId=x=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x);
const fail=(code,message)=>Object.assign(new Error(message),{code});
export function newLocalId(crypto=globalThis.crypto){
 const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
 return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
export function recordingManifest({id,title="Untitled recording",sampleRate,gainDb=0,microphoneId=null,now=Date.now()}){
 if(!validId(id)||typeof title!=="string"||!title.trim()||title.length>160||
 !Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>192000||
 !Number.isFinite(gainDb)||gainDb< -24||gainDb>18||!Number.isFinite(now))throw fail("invalid","Invalid recording settings.");
 return {id,title:title.trim(),schemaVersion:1,createdAt:now,updatedAt:now,
  sampleRate,channels:1,bitDepth:16,encoding:"pcm-s16le",gainDb,
  microphoneId:typeof microphoneId==="string"&&microphoneId.length<=1024?microphoneId:null,
  status:"recording",chunkCount:0,frames:0,bytes:0,approved:false,exportedAt:null,transcription:"",categories:[]};
}
export function validateChunk(buffer,sequence){
 if(!(buffer instanceof ArrayBuffer)||!Number.isSafeInteger(sequence)||sequence<0||
 !buffer.byteLength||buffer.byteLength>MAX_CHUNK_BYTES||buffer.byteLength%2)throw fail("invalid","Invalid PCM chunk.");
 return buffer.byteLength/2;
}
export function nextManifest(manifest,sequence,buffer,now){
 const frames=validateChunk(buffer,sequence);
 if(!manifest||manifest.status!=="recording"||manifest.chunkCount!==sequence||
 !Number.isSafeInteger(manifest.frames+frames)||!Number.isSafeInteger(manifest.bytes+buffer.byteLength))throw fail("sequence","Recording chunk is out of sequence.");
 return {...manifest,chunkCount:sequence+1,frames:manifest.frames+frames,bytes:manifest.bytes+buffer.byteLength,updatedAt:now};
}
/** Library edits are intentionally limited to finalized manifests. Preserve
 * updatedAt (finalization time), PCM counters, format and original samples. */
export function editRecordingManifest(m,patch){
 if(!m||!["completed","interrupted"].includes(m.status))throw fail("invalid","Only saved recordings can be changed.");
 if(!patch||Object.keys(patch).some(k=>k!=="title"&&k!=="transcription"&&k!=="categories"))throw fail("invalid","Invalid library edit.");
 const next={...m};
 if(Object.hasOwn(patch,"title")){if(typeof patch.title!=="string"||!patch.title.trim()||patch.title.length>160)throw fail("invalid","Enter a recording name of up to 160 characters.");next.title=deviceRecordingTitle(patch.title);}
 if(Object.hasOwn(patch,"transcription")){if(typeof patch.transcription!=="string"||patch.transcription.length>MAX_TRANSCRIPTION_LENGTH)throw fail("invalid","Transcription must be text of up to "+MAX_TRANSCRIPTION_LENGTH+" characters.");next.transcription=patch.transcription;next.transcriptionState="manual";}
 if(Object.hasOwn(patch,"categories"))next.categories=parseCategories(patch.categories);
 return next;
}
/** Explicit field whitelist: never persist voice-test audio or unexpected payloads. */
export function voiceCalibrationRecord(v){
 const c=v.calibration||{},r=v.result||{};
 return {id:"latest-voice",capturedAt:v.capturedAt,ambientCapturedAt:v.ambientCapturedAt,deviceId:v.deviceId,sampleRate:v.sampleRate,calibration:{status:c.status,gainDb:c.gainDb,peak:c.peak,typical:c.typical,adjusted:c.adjusted,requiredActivePeak:c.requiredActivePeak},result:{levels:Array.isArray(r.levels)?r.levels.filter(x=>x===null||Number.isFinite(x)).slice(0,40):[],peak:r.peak,typical:r.typical,clipped:r.clipped,verdict:r.verdict}};
}
export function leaseIsLive(lock,now){return Boolean(lock&&Number.isFinite(lock.expiresAt)&&lock.expiresAt>now);}
export function openRecordingStore({indexedDB=globalThis.indexedDB,name=DATABASE_NAME,clock=Date.now,crypto=globalThis.crypto,onVersionChange=()=>{}}={}){
 return new Promise((resolve,reject)=>{
  if(!indexedDB){reject(fail("unsupported","Local recording storage is unavailable."));return;}
  let request;try{request=indexedDB.open(name,SCHEMA_VERSION);}catch(e){reject(e);return;}
  let abandoned=false;
  request.onupgradeneeded=()=>{
   const db=request.result;
   // Additive migrations only. Never drop a store or overwrite user records.
   if(!db.objectStoreNames.contains("recordings"))db.createObjectStore("recordings",{keyPath:"id"});
   if(!db.objectStoreNames.contains("chunks"))db.createObjectStore("chunks",{keyPath:["recordingId","sequence"]}).createIndex("recordingId","recordingId",{unique:false});
   if(!db.objectStoreNames.contains("control"))db.createObjectStore("control",{keyPath:"id"});
   // v2 removes only the obsolete test-audio field; keep calibration and all recordings.
   const control=request.transaction.objectStore("control"),legacy=control.get("latest-voice");
   legacy.onsuccess=()=>{if(legacy.result&&Object.hasOwn(legacy.result,"audio"))control.put(voiceCalibrationRecord(legacy.result));};
  };
  request.onblocked=()=>{abandoned=true;reject(fail("blocked","Close other studio tabs and try again."));};
  request.onerror=()=>reject(request.error||fail("storage","Unable to open local storage."));
  request.onsuccess=()=>{
   const db=request.result;if(abandoned){db.close();return;}
   db.onversionchange=()=>{db.close();onVersionChange();};
   resolve(makeStore(db,clock,crypto));
  };
 });
}
/** Transaction callback API. Resolve only on transaction completion, not on
 * individual request success. Abort on validation errors or quota failures. */
function transaction(db,names,mode,work){
 return new Promise((resolve,reject)=>{
  let tx,result,error;
  // Request a disk-flush durability hint for writes where supported. Older browsers
  // may reject the options argument; fall back only for unsupported options.
  try{
   if(mode==='readwrite'){
    try{tx=db.transaction(names,mode,{durability:'strict'});}
    catch(e){if(!(e instanceof TypeError)&&e?.name!=='NotSupportedError')throw e;tx=db.transaction(names,mode);}
   }else tx=db.transaction(names,mode);
  }catch(e){reject(e);return;}
  const abort=e=>{error=e;try{tx.abort();}catch{}};
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(error||tx.error||fail("storage","Local save did not complete."));
  tx.onerror=()=>{}; // Default IDB error handling aborts the whole transaction.
  const get=(store,key,fn)=>{
   const req=tx.objectStore(store).get(key);
   req.onsuccess=()=>{try{fn(req.result);}catch(e){abort(e);}};
  };
  const set=value=>{result=value;};
  try{work({tx,get,set});}catch(e){abort(e);}
 });
}
function makeStore(db,clock,crypto){
 const run=(stores,mode,fn)=>transaction(db,stores,mode,fn);
 const write=["recordings","chunks","control"];
 const owned=(get,recordingId,owner,now,fn)=>get("control",LOCK,lock=>{
  if(!lock||lock.recordingId!==recordingId||lock.owner!==owner||!leaseIsLive(lock,now))throw fail("lease","Recording ownership expired. Recover the saved recording before continuing.");
  fn(lock);
 });
 function restoreOwned(get,owner,fn,{allowExpired=false}={}){
  get("control",RESTORE,j=>{if(!j||j.owner!==owner||(!allowExpired&&j.expiresAt<=clock()))throw fail("restore","Restore session expired. Select the ZIP files again.");fn(j);});
 }
 function removeStaged(tx,get,j,set){
  const records=tx.objectStore("recordings"),chunks=tx.objectStore("chunks");
  // Only remove chunks known to have been added by this journal. Never touch
  // any manifest or any other chunk, even after a crashed or competing tab.
  for(const entry of j.entries){
   const req=records.get(entry.m.id);
   req.onsuccess=()=>{if(req.result){tx.abort();return;}for(let i=0;i<entry.count;i++)chunks.delete([entry.m.id,i]);};
  }
  tx.objectStore("control").delete(RESTORE);set(true);
 }
 return {
  close:()=>db.close(),
  clearExpiredRestore:()=>run(write,"readwrite",({tx,get,set})=>get("control",RESTORE,j=>{
   if(!j){set(false);return;}if(j.expiresAt>clock())throw fail("busy","Another restore is in progress.");
   removeStaged(tx,get,j,set);
  })),
  beginRestore:async manifests=>{
   await run(write,"readwrite",({tx,get,set})=>get("control",RESTORE,j=>{
    if(!j){set(false);return;}if(j.expiresAt>clock())throw fail("busy","Another restore is in progress.");removeStaged(tx,get,j,set);
   }));
   const owner=newLocalId(crypto);
   if(!Array.isArray(manifests)||manifests.length>10000||new Set(manifests.map(m=>m.id)).size!==manifests.length)throw fail("invalid","Invalid restore manifest.");
   return run(write,"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
    if(lock)throw fail("busy","Finish or recover the active recording before restoring.");
    get("control",RESTORE,j=>{
     if(j)throw fail("busy","Another restore is in progress.");
     const entries=[],skipped=[];
     let i=0;function next(){
      if(i===manifests.length){tx.objectStore("control").add({id:RESTORE,owner,entries,expiresAt:clock()+RESTORE_MS});set({owner,ids:entries.map(e=>e.m.id),skipped});return;}
      const m=manifests[i++];
      if(!validId(m.id)||!["completed","interrupted"].includes(m.status)||!Number.isSafeInteger(m.frames)||m.frames<0||m.bytes!==m.frames*2||!Number.isSafeInteger(m.chunkCount)||m.chunkCount<0||m.chunkCount>m.frames)throw fail("invalid","Invalid recording metadata.");
      get("recordings",m.id,existing=>{if(existing)skipped.push(m.id);else entries.push({m,count:0,bytes:0});next();});
     }next();
    });
   }));
  },
  appendRestore:(owner,id,sequence,buffer)=>{
   validateChunk(buffer,sequence);const pcm=buffer.slice(0);
   return run(write,"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
    if(lock)throw fail("busy","A recording started during restore.");
    restoreOwned(get,owner,j=>{const e=j.entries.find(e=>e.m.id===id);
     if(!e||e.count!==sequence||sequence>=e.m.chunkCount||e.bytes+pcm.byteLength>e.m.bytes)throw fail("invalid","Invalid restore audio sequence.");
     get("recordings",id,existing=>{if(existing)throw fail("conflict","A recording with this ID already exists.");
      tx.objectStore("chunks").add({recordingId:id,sequence,frames:pcm.byteLength/2,pcm});e.count++;e.bytes+=pcm.byteLength;j.expiresAt=clock()+RESTORE_MS;tx.objectStore("control").put(j);set(true);
     });
    });
   }));
  },
  finishRestore:(owner,historical)=>run(write,"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
   if(lock)throw fail("busy","A recording started during restore.");
   restoreOwned(get,owner,j=>{
    if(j.entries.some(e=>e.count!==e.m.chunkCount||e.bytes!==e.m.bytes))throw fail("invalid","Incomplete restored recording.");
    for(const e of j.entries)tx.objectStore("recordings").add(e.m);
    // Historical calibrations are deliberately isolated from active microphone
    // setup: a browser/device change must never silently activate old gain.
    const key="restored-calibration-"+historical.backupId;
    get("control",key,existing=>{
     if(!existing)tx.objectStore("control").add({...historical,id:key});
     tx.objectStore("control").delete(RESTORE);set({imported:j.entries.length,historicalSaved:!existing});
    });
   });
  })),
  cancelRestore:owner=>run(write,"readwrite",({tx,get,set})=>restoreOwned(get,owner,j=>removeStaged(tx,get,j,set),{allowExpired:true})),

  getBackupHistory:()=>run(["control"],"readonly",({get,set})=>get("control","backup-history",v=>set(v||null))),
  recordBackupProgress:update=>run(["control"],"readwrite",({tx,get,set})=>get("control","backup-history",history=>{const next=applyBackupProgress(history,update,clock());tx.objectStore("control").put(next);set(next);})),
  getAcapelaExport:()=>run(["control"],"readonly",({get,set})=>get("control","acapela-export",v=>set(v||null))),
  setAcapelaExport:value=>run(["control"],"readwrite",({tx,set})=>{tx.objectStore("control").put({...value,id:"acapela-export"});set(true);}),
  clearAcapelaExport:()=>run(["control"],"readwrite",({tx,set})=>{tx.objectStore("control").delete("acapela-export");set(true);}),
  getMessageBankingExport:()=>run(["control"],"readonly",({get,set})=>get("control","message-banking-export",v=>set(v||null))),
  setMessageBankingExport:value=>run(["control"],"readwrite",({tx,set})=>{tx.objectStore("control").put({...value,id:"message-banking-export"});set(true);}),
  clearMessageBankingExport:()=>run(["control"],"readwrite",({tx,set})=>{tx.objectStore("control").delete("message-banking-export");set(true);}),
  clearSaveFolder:()=>run(["control"],"readwrite",({tx,set})=>{tx.objectStore("control").delete("save-folder");set(true);}),
  getSaveFolder:()=>run(["control"],"readonly",({get,set})=>get("control","save-folder",v=>set(v?.handle||null))),
  setSaveFolder:handle=>run(["control"],"readwrite",({tx,set})=>{if(!handle||handle.kind!=="directory")throw fail("invalid","Choose a folder.");tx.objectStore("control").put({id:"save-folder",handle});set(true);}),
  /** Actual write/read/delete probe, without creating a recording. */
  probe:()=>run(["control"],"readwrite",({tx,set})=>{
   const store=tx.objectStore("control"),id="probe-"+newLocalId(crypto);
   store.add({id,value:new ArrayBuffer(4096)});
   const req=store.get(id);
   req.onsuccess=()=>{if(req.result?.value?.byteLength===4096){store.delete(id);set(true);}else{tx.abort();}};
  }),
  /** One singleton ambient sample, atomically replaced by a newer usable test. */
  saveAmbientSample:sample=>run(["control"],"readwrite",({tx,get,set})=>{
   if(!sample||!(sample.audio instanceof Blob)||!sample.audio.size||sample.audio.size>16*1024*1024||!Number.isFinite(sample.capturedAt)||!sample.profile?.deviceId)throw fail("invalid","Invalid ambient sample.");
   get("control","latest-ambient",previous=>{
    if(previous&&previous.capturedAt>sample.capturedAt){set(false);return;}
    tx.objectStore("control").put({...sample,id:"latest-ambient"});set(true);
   });
  }),
  saveVoiceSample:sample=>run(["control"],"readwrite",({tx,get,set})=>{
   if(!sample||!Number.isFinite(sample.capturedAt)||!sample.deviceId||!sample.calibration)throw fail("invalid","Invalid voice calibration.");
   get("control","latest-voice",previous=>{if(previous&&previous.capturedAt>sample.capturedAt){set(false);return;}tx.objectStore("control").put(voiceCalibrationRecord(sample));set(true);});
  }),
  getVoiceSample:()=>run(["control"],"readonly",({get,set})=>get("control","latest-voice",value=>set(value||null))),
  getCalibrationTests:()=>run(["control"],"readonly",({get,set})=>get("control","latest-ambient",ambient=>get("control","latest-voice",voice=>set({ambient:ambient||null,voice:voice||null})))),
  getAmbientSample:()=>run(["control"],"readonly",({get,set})=>get("control","latest-ambient",value=>set(value||null))),
  clearAmbientSample:()=>run(["control"],"readwrite",({tx,set})=>{tx.objectStore("control").delete("latest-ambient");set(true);}),
  list:()=>run(["recordings"],"readonly",({tx,set})=>{
   const req=tx.objectStore("recordings").getAll();req.onsuccess=()=>set(req.result.sort((a,b)=>b.createdAt-a.createdAt));
  }),
  get:id=>run(["recordings"],"readonly",({get,set})=>get("recordings",id,set)),
  getRecordingStatuses:ids=>run(["control"],"readonly",({get,set})=>{
   const result=Object.create(null);let remaining=ids.length;
   if(!remaining){set(result);return;}
   for(const id of ids)get("control","device-copy-"+id,v=>get("control","processing-"+id,processing=>{get("control","full-save-"+id,fullSave=>{if(v||processing||fullSave)result[id]={...v,processing:processing||null,fullSave:fullSave?.fingerprint||null};if(!--remaining)set(result);});}));
  }),
  // The first confirmed crop is independent of the replaceable MP3 and its
  // processing token. IndexedDB serializes competing tabs' first writes.
  lockEdgeTrim:(id,candidate=null)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("recordings",id,m=>{
   if(!m||!["completed","interrupted"].includes(m.status)||!m.frames)throw fail("invalid","Invalid recording for silence trimming.");
   const key="edge-trim-"+id,valid=trim=>currentEdgeTrim(trim,m.frames,m.sampleRate);
   get("control",key,saved=>{
    if(saved?.trim?.version===EDGE_TRIM_VERSION){if(!valid(saved.trim))throw fail("invalid","Saved silence crop is invalid.");set(saved.trim);return;}
    // Obsolete boundaries may have incorrectly locked room noise or clicks.
    // Adopt only current-version crops, otherwise persist a fresh analysis.
    get("control","processed-audio-"+id,previous=>{
     const trim=valid(previous?.inspection?.edgeTrim)?previous.inspection.edgeTrim:candidate;
     if(trim===null){set(null);return;}
     if(!valid(trim))throw fail("invalid","Invalid silence crop.");
     const {sourceFrames,sampleRate,startFrame,endFrame,leadingSilenceFrames,trailingSilenceFrames}=trim;
     const fixed={version:EDGE_TRIM_VERSION,sourceFrames,sampleRate,startFrame,endFrame,leadingSilenceFrames,trailingSilenceFrames};
     tx.objectStore("control").put({id:key,trim:fixed});set(fixed);
    });
   });
  })),
  beginProcessing:(id,token,choices)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("recordings",id,m=>{
   if(!m||!["completed","interrupted"].includes(m.status)||!m.frames||!validId(token))throw fail("invalid","Invalid processing request.");
   const meta={id:"processing-"+id,token,choices:processingChoices(choices),state:"pending"};
   tx.objectStore("control").put(meta);set(meta);
  })),
  commitProcessed:(id,token,artifact)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("recordings",id,m=>get("control","processing-"+id,meta=>{
   if(!m||meta?.token!==token||meta.state!=="pending"){set(null);return;}
   if(!(artifact.blob instanceof Blob)||artifact.blob.type!=="audio/mpeg"||!artifact.blob.size||artifact.bitrate!==MP3_BITRATE||!MP3_RATES.includes(artifact.sampleRate)||!Number.isSafeInteger(artifact.frames)||artifact.frames<1)throw fail("invalid","Invalid processed MP3.");
   const pcm=artifact.pcmWav;
   if(pcm&&(!(pcm.blob instanceof Blob)||pcm.blob.type!=="audio/wav"||!Number.isSafeInteger(pcm.frames)||pcm.frames<1||pcm.frames>m.frames||pcm.sampleRate!==m.sampleRate||pcm.blob.size!==44+pcm.frames*2))throw fail("invalid","Invalid processed WAV.");
   const next={...meta,state:"ready",bytes:artifact.blob.size,frames:artifact.frames,sampleRate:artifact.sampleRate,bitrate:artifact.bitrate,completedAt:clock()};
   tx.objectStore("control").put({id:"processed-audio-"+id,token,blob:artifact.blob,inspection:artifact.inspection||null,levels:artifact.levels||null,pcmWav:pcm||null});tx.objectStore("control").put(next);set(next);
  }))),
  failProcessing:(id,token)=>run(["control"],"readwrite",({tx,get,set})=>get("control","processing-"+id,meta=>{
   if(meta?.token!==token||meta.state!=="pending"){set(null);return;}
   const next={...meta,state:"failed"};tx.objectStore("control").put(next);set(next);
  })),
  getProcessedAudio:id=>run(["control"],"readonly",({get,set})=>get("control","processing-"+id,meta=>{
   if(meta?.state!=="ready"){set(null);return;}
   get("control","processed-audio-"+id,entry=>set(entry?.token===meta.token&&entry.blob?.size===meta.bytes?{...meta,blob:entry.blob,inspection:entry.inspection||null,levels:entry.levels||null}:null));
  })),
  recordNoiseAssessment:(id,token,assessment,voiceAssessment)=>run(["control"],"readwrite",({tx,get,set})=>get("control","processing-"+id,meta=>{
   if(meta?.state!=="ready"||meta.token!==token){set(false);return;}
   get("control","processed-audio-"+id,entry=>{
    if(entry?.token!==token||!entry.inspection){set(false);return;}
    tx.objectStore("control").put({...entry,inspection:{...entry.inspection,noiseAssessment:assessment,...(voiceAssessment?{voiceAssessment}:{})}});set(true);
   });
  })),
  getProcessedWav:id=>run(["control"],"readonly",({get,set})=>get("control","processing-"+id,meta=>{
   if(meta?.state!=="ready"){set(null);return;}
   get("control","processed-audio-"+id,entry=>set(entry?.token===meta.token&&entry.pcmWav?{...entry.pcmWav,token:meta.token}:null));
  })),
  recordFullSave:(id,fingerprint)=>run(["control"],"readwrite",({tx,set})=>{tx.objectStore("control").put({id:"full-save-"+id,fingerprint});set(true);}),
  recordFullSaveIfCurrent:(id,token,fingerprint)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("recordings",id,m=>get("control","processing-"+id,processing=>get("control","processed-device-"+id,device=>get("control","device-copy-"+id,copy=>{
   if(!m||!recordingStatus(m,copy).saved||processing?.state!=="ready"||processing.token!==token||device?.token!==token||saveFingerprint(m,processing)!==fingerprint){set(false);return;}
   tx.objectStore("control").put({id:"full-save-"+id,fingerprint});set(true);
  }))))),
  getProcessedDevice:id=>run(["control"],"readonly",({get,set})=>get("control","processed-device-"+id,v=>set(v||null))),
  recordProcessedDevice:(id,file)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("recordings",id,m=>{
   if(!m||!file?.filename||!file.handle||!file.sha256)throw fail("invalid","Invalid device MP3.");
   tx.objectStore("control").put({...file,id:"processed-device-"+id});set(true);
  })),
  recordVerifiedWav:(id,startChunk,endChunk,deviceFile)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("recordings",id,m=>{
   get("control","device-copy-"+id,previous=>{
    const next=verifiedWavState(m,previous,startChunk,endChunk,clock(),deviceFile);
    // Keep pre-existing titles until a save is actually verified. A complete
    // single WAV uses the actual device filename (without its extension).
    const title=startChunk===0&&endChunk===m.chunkCount&&deviceFile?.filename?deviceRecordingTitle(deviceFile.filename):deviceRecordingTitle(m.title);
    if(title!==m.title)tx.objectStore("recordings").put({...m,title});
    tx.objectStore("control").put(next);set({...next,recordingTitle:title});
   });
  })),
  /** An explicitly confirmed extra device WAV is an independent local recording.
   * Copy exactly the exported chunk range in one atomic transaction; original
   * and existing files are never changed. The WAV is verified before calling. */
  addVerifiedWavCopy:(sourceId,start,end,filename,deviceFile)=>run(write,"readwrite",({tx,get,set})=>get("recordings",sourceId,source=>{
   if(!source||!["completed","interrupted"].includes(source.status)||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>source.chunkCount||typeof filename!=="string"||!filename.toLowerCase().endsWith(".wav"))throw fail("invalid","Invalid saved WAV copy.");
   const id=newLocalId(crypto),now=clock(),title=filename.slice(0,-4).trim().slice(0,160)||"Recording copy";
   const copy=recordingManifest({id,title,sampleRate:source.sampleRate,gainDb:source.gainDb,microphoneId:source.microphoneId,now});
   let current=start,frames=0,bytes=0;
   function next(){
    if(current===end){const m={...copy,categories:source.categories||[],status:"completed",chunkCount:end-start,frames,bytes};
     if(!frames)throw fail("invalid","Copy has no audio.");
     tx.objectStore("recordings").add(m);tx.objectStore("control").add({...verifiedWavState(m,null,0,m.chunkCount,now,deviceFile),filename});set(m);return;}
    get("chunks",[sourceId,current],chunk=>{
     if(!chunk||chunk.sequence!==current||chunk.recordingId!==sourceId||validateChunk(chunk.pcm,current)!==chunk.frames)throw fail("invalid","Original audio is incomplete.");
     frames+=chunk.frames;bytes+=chunk.pcm.byteLength;
     tx.objectStore("chunks").add({recordingId:id,sequence:current-start,frames:chunk.frames,pcm:chunk.pcm});current++;next();
    });
   }next();
  })),
  updateRecording:(id,patch)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
   if(lock?.recordingId===id)throw fail("busy","This recording is still active.");
   get("recordings",id,m=>{const updated=editRecordingManifest(m,patch);tx.objectStore("recordings").put(updated);set(updated);});
  })),
  claimTranscription:id=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
   if(lock){set(null);return;}
   get("control",TRANSCRIPTION,lease=>{
    const now=clock();if(leaseIsLive(lease,now)){set(null);return;}
    get("recordings",id,m=>{
     if(!needsTranscription(m)){set(null);return;}
     const record={...m,transcriptionState:"pending"};
     tx.objectStore("recordings").put(record);
     const owner=newLocalId(crypto);tx.objectStore("control").put({id:TRANSCRIPTION,recordingId:id,owner,expiresAt:now+LEASE_MS});set({owner,record});
    });
   });
  })),
  renewTranscription:(id,owner)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("control",TRANSCRIPTION,lease=>{
   if(!lease||lease.owner!==owner||lease.recordingId!==id||!leaseIsLive(lease,clock())){set(false);return;}
   get("control",LOCK,lock=>get("recordings",id,m=>{
    if(lock||!m||m.transcriptionState!=="pending"){set(false);return;}
    tx.objectStore("control").put({...lease,expiresAt:clock()+LEASE_MS});set(true);
   }));
  })),
  releaseTranscription:owner=>run(["control"],"readwrite",({tx,get,set})=>get("control",TRANSCRIPTION,lease=>{
   if(lease?.owner===owner)tx.objectStore("control").delete(TRANSCRIPTION);set(true);
  })),
  transcriptionLease:()=>run(["control"],"readonly",({get,set})=>get("control",TRANSCRIPTION,lease=>set(leaseIsLive(lease,clock())?lease:null))),
  finishTranscription:(id,owner,text,failed=false)=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("control",TRANSCRIPTION,lease=>{
   if(lease?.owner!==owner||lease.recordingId!==id||!leaseIsLive(lease,clock())){set(null);return;}
   get("control",LOCK,lock=>get("recordings",id,m=>{
    if(lock||!m||m.transcriptionState!=="pending"||m.transcription){set(null);return;}
    if(typeof text!=="string"||text.length>MAX_TRANSCRIPTION_LENGTH)throw fail("invalid","Transcription exceeds the supported text length.");
    const updated={...m,transcription:failed?"":text,transcriptionState:failed?"failed":"complete"};
    tx.objectStore("recordings").put(updated);set(updated);
   }));
  })),
  retryTranscription:id=>run(["recordings"],"readwrite",({tx,get,set})=>get("recordings",id,m=>{
   if(!m||!["completed","interrupted"].includes(m.status)||!m.frames||m.transcriptionState!=="failed"||m.transcription){set(null);return;}
   const updated={...m,transcriptionState:"pending"};tx.objectStore("recordings").put(updated);set(updated);
  })),
  /** Explicit confirmed deletion only. Metadata and all audio chunks are
   * removed in one transaction; failure rolls back the entire deletion. */
  deleteRecording:id=>run(write,"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
   if(lock?.recordingId===id)throw fail("busy","This recording is still active.");
   get("recordings",id,m=>{
    if(!m||!["completed","interrupted"].includes(m.status))throw fail("invalid","Only saved recordings can be deleted.");
    const cursor=tx.objectStore("chunks").index("recordingId").openCursor(id);
    cursor.onsuccess=()=>{try{const c=cursor.result;if(c){c.delete();c.continue();}else{tx.objectStore("recordings").delete(id);tx.objectStore("control").delete("device-copy-"+id);tx.objectStore("control").delete("processing-"+id);tx.objectStore("control").delete("processed-audio-"+id);tx.objectStore("control").delete("processed-device-"+id);tx.objectStore("control").delete("edge-trim-"+id);tx.objectStore("control").delete("full-save-"+id);set(true);}}catch{tx.abort();}};
   });
  })),
  /** Acquire exclusive capture lease and create manifest in one transaction.
   * A stale lease must be explicitly recovered first, never silently replaced. */
  begin:settings=>{
   const now=clock(),id=newLocalId(crypto),owner=newLocalId(crypto);
   const manifest=recordingManifest({...settings,id,now});
   return run(["recordings","control"],"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
    if(lock)throw fail(leaseIsLive(lock,now)?"busy":"recovery-required","Another recording must finish or be recovered first.");
    get("control",RESTORE,j=>{if(j&&j.expiresAt>now)throw fail("busy","Restore is in progress.");
     get("control",TRANSCRIPTION,t=>{if(leaseIsLive(t,now))throw fail("transcription-busy","Local transcription is pausing. Please select Start again.");
     tx.objectStore("recordings").add(manifest);
     tx.objectStore("control").add({id:LOCK,recordingId:id,owner,expiresAt:now+LEASE_MS});
     set({manifest,owner});
    });});
   }));
  },
  /** Append exactly one sequential mono PCM chunk; caller must await commit.
   * Use <=1 MiB chunks. No retry with a different sequence after uncertain
   * failure: read manifest first to determine what actually committed. */
  append:(id,owner,sequence,buffer)=>{
   validateChunk(buffer,sequence);
   const pcm=buffer.slice(0); // Own input while transaction is queued.
   const now=clock();
   return run(write,"readwrite",({tx,get,set})=>owned(get,id,owner,now,lock=>get("recordings",id,manifest=>{
    const updated=nextManifest(manifest,sequence,pcm,now);
    tx.objectStore("chunks").add({recordingId:id,sequence,frames:pcm.byteLength/2,pcm});
    tx.objectStore("recordings").put(updated);
    tx.objectStore("control").put({...lock,expiresAt:now+LEASE_MS});
    set(updated);
   })));
  },
  heartbeat:(id,owner)=>run(["control"],"readwrite",({tx,get,set})=>{
   const now=clock();owned(get,id,owner,now,lock=>{tx.objectStore("control").put({...lock,expiresAt:now+LEASE_MS});set(true);});
  }),
  finish:(id,owner)=>run(["recordings","control"],"readwrite",({tx,get,set})=>{
   const now=clock();owned(get,id,owner,now,()=>get("recordings",id,manifest=>{
    if(!manifest||manifest.status!=="recording")throw fail("invalid","Recording not found.");
    const updated={...manifest,status:"completed",updatedAt:now,...(manifest.frames?{transcriptionState:"pending"}:{})};
    tx.objectStore("recordings").put(updated);tx.objectStore("control").delete(LOCK);set(updated);
   }));
  }),
  /** Recover only after lease expires. Committed audio is retained exactly;
   * the old writer is fenced out. No uncommitted tail can be reconstructed. */
  recover:()=>run(["recordings","control"],"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
   const now=clock();
   if(!lock){set(null);return;}
   if(leaseIsLive(lock,now))throw fail("busy","Recording may still be active in another tab.");
   get("recordings",lock.recordingId,manifest=>{
    if(!manifest||manifest.status!=="recording")throw fail("corrupt","Recovery metadata is inconsistent. No data was deleted.");
    const updated={...manifest,status:"interrupted",updatedAt:now};
    tx.objectStore("recordings").put(updated);tx.objectStore("control").delete(LOCK);set(updated);
   });
  })),
  /** Recover every unfinished manifest only when no live writer exists.
   * Validate committed chunks in the same transaction before changing metadata.
   * Never repair by truncation or deleting audio. A corrupt draft stays untouched. */
  recoverInterrupted:()=>run(write,"readwrite",({tx,get,set})=>get("control",LOCK,lock=>{
   const now=clock();
   if(leaseIsLive(lock,now))throw fail("busy","A recording may still be active in another tab.");
   const records=tx.objectStore("recordings"),chunks=tx.objectStore("chunks");
   const req=records.getAll();
   req.onsuccess=()=>{
    const pending=req.result.filter(m=>m.status==="recording"),recovered=[],invalid=[];
    if(lock&&!pending.some(m=>m.id===lock.recordingId)){set({recovered,invalid:[lock.recordingId]});return;}
    function next(){
     const m=pending.shift();
     if(!m){set({recovered,invalid});return;}
     let count=0,frames=0,bytes=0,valid=true;
     const cursor=chunks.index("recordingId").openCursor(m.id);
     cursor.onsuccess=()=>{
      const item=cursor.result;
      if(item){const c=item.value;
       if(c.recordingId!==m.id||c.sequence!==count||!(c.pcm instanceof ArrayBuffer)||!c.pcm.byteLength||c.pcm.byteLength>MAX_CHUNK_BYTES||c.pcm.byteLength%2||c.frames!==c.pcm.byteLength/2)valid=false;
       count++;frames+=Number(c.frames);bytes+=c.pcm?.byteLength||0;item.continue();return;
      }
      if(!valid||count!==m.chunkCount||frames!==m.frames||bytes!==m.bytes||!Number.isInteger(m.sampleRate)||m.sampleRate<8000||m.sampleRate>192000){invalid.push(m.id);next();return;}
      const updated={...m,status:"interrupted",updatedAt:now};
      records.put(updated);if(lock?.recordingId===m.id)tx.objectStore("control").delete(LOCK);
      recovered.push(updated);next();
     };
    }
    next();
   };
  })),
  /** Inspect without stealing ownership. Useful before showing recovery UI. */
  captureState:()=>run(["control"],"readonly",({get,set})=>get("control",LOCK,lock=>set(lock?{recordingId:lock.recordingId,live:leaseIsLive(lock,clock()),expiresAt:lock.expiresAt}:null))),
  /** Fetch one bounded chunk per transaction to avoid loading a large recording. */
  readChunk:(id,sequence)=>run(["chunks"],"readonly",({get,set})=>get("chunks",[id,sequence],set))
 };
}
/** Estimate is advisory; only a completed write confirms actual capacity. */
export async function storageEstimate(storage=globalThis.navigator?.storage){
 try{
  if(!storage?.estimate)return {usage:null,quota:null,available:null};
  const {usage,quota}=await storage.estimate();
  if(!Number.isFinite(usage)||!Number.isFinite(quota)||usage<0||quota<0)return {usage:null,quota:null,available:null};
  return {usage,quota,available:Math.max(0,quota-usage)};
 }catch{return {usage:null,quota:null,available:null};}
}
/** Call only from explicit user action, never assume permission or permanence. */
export async function requestStoragePersistence(storage=globalThis.navigator?.storage){
 try{
  if(await storage?.persisted?.())return "granted";
  if(!storage?.persist)return "unsupported";
  return await storage.persist()?"granted":"denied";
 }catch{return "unavailable";}
}


