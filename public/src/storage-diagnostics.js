/** Isolated synthetic storage tests; never access the real recording database.
 * No microphone permission, no network calls, no audio playback.
 */
import {openRecordingStore,newLocalId,LEASE_MS,storageEstimate,DATABASE_NAME} from "./recording-storage.js?v=duplicate-save-1";
import {planBackup,buildBackupVolume} from "./backup.js";
import {inspectBackup,restoreBackup} from "./restore.js";
import {buildOriginalWav} from "./wav-export.js";
export const CHECKS=[
 ["browser","Browser compatibility"],["database","Database creation"],["write","Audio data storage"],
 ["read","Audio data retrieval"],["integrity","Data integrity"],["lock","Multiple-tab protection"],
 ["recovery","Interrupted recording recovery"],["backup","ZIP backup and restore"],["persistence","Persistent storage support"],["cleanup","Storage cleanup"]
];
const requireCondition=(condition,message)=>{if(!condition)throw new Error(message);};
async function expectFailure(action,code){
 try{await action();}catch(error){requireCondition(error?.code===code,"Expected "+code+" rejection.");return;}
 throw new Error("Expected operation to be rejected.");
}
export function syntheticPCM(frames=48000){
 const pcm=new ArrayBuffer(frames*2),view=new DataView(pcm);
 for(let i=0;i<frames;i++)view.setInt16(i*2,Math.round(8192*Math.sin(2*Math.PI*440*i/48000)),true);
 return pcm;
}
export function sameBytes(a,b){
 if(!(a instanceof ArrayBuffer)||!(b instanceof ArrayBuffer)||a.byteLength!==b.byteLength)return false;
 const x=new Uint8Array(a),y=new Uint8Array(b);
 return x.every((v,i)=>v===y[i]);
}
export async function runStorageDiagnostics(report,{environment=globalThis,open=openRecordingStore}={}){
 const results=new Map();let a=null,b=null,name=null,now=1000,created=false;
 const names=[];
 const emit=(key,state,detail)=>{results.set(key,{state,detail});report(key,state,detail);};
 const step=async(key,action)=>{
  emit(key,"running","Testing…");
  try{const result=await action();emit(key,result?.state||"pass",result?.detail||"Passed");return true;}
  catch(error){emit(key,"fail",error?.message||"Test failed.");return false;}
 };
 const skipRemaining=()=>{for(const [key] of CHECKS)if(!results.has(key)&&key!=="cleanup")emit(key,"skip","Previous required test failed.");};
 const connections=[];
 try{
  if(!await step("browser",async()=>{
   requireCondition(environment.isSecureContext===true,"A secure HTTPS connection is required.");
   requireCondition(environment.indexedDB&&environment.crypto?.getRandomValues,"IndexedDB or secure random IDs unavailable.");
   return {detail:"Secure context, IndexedDB and secure random IDs available."};
  }))return;
  if(!await step("database",async()=>{
   name="alsvoice-storage-diagnostic-"+newLocalId(environment.crypto);
   requireCondition(name!==DATABASE_NAME,"Unsafe diagnostic database name.");
   // Record name before opening so cleanup is attempted even on partial failure.
   created=true;names.push(name);
   const opts={indexedDB:environment.indexedDB,crypto:environment.crypto,name,clock:()=>now};
   a=await open(opts);connections.push(a);
   b=await open(opts);connections.push(b);
   requireCondition(await a.probe(),"Write probe failed.");
   requireCondition((await a.list()).length===0,"Test database was not empty.");
   return {detail:"Separate database opened in two connections; write probe passed."};
  }))return;
  const pcm=syntheticPCM(),second=syntheticPCM(12000);
  let manifest,owner,id;
  if(!await step("write",async()=>{
   ({manifest,owner}=await a.begin({title:"Synthetic diagnostic",sampleRate:48000,gainDb:3}));
   id=manifest.id;
   await a.append(id,owner,0,pcm);await a.append(id,owner,1,second);
   return {detail:"Two synthetic PCM chunks committed (120,000 bytes)."};
  }))return;
  if(!await step("read",async()=>{
   const saved=await b.get(id),first=await b.readChunk(id,0),last=await b.readChunk(id,1);
   requireCondition(saved?.frames===60000&&saved.bytes===120000&&saved.chunkCount===2,"Incorrect saved metadata.");
   requireCondition(first?.frames===48000&&last?.frames===12000,"Incorrect chunk lengths.");
   return {detail:"Both chunks and their recording metadata retrieved."};
  }))return;
  if(!await step("integrity",async()=>{
   requireCondition(sameBytes((await b.readChunk(id,0)).pcm,pcm)&&sameBytes((await b.readChunk(id,1)).pcm,second),"PCM bytes changed.");
   await expectFailure(()=>a.append(id,owner,1,second),"sequence");
   requireCondition((await a.get(id)).chunkCount===2,"Duplicate append changed metadata.");
   requireCondition(sameBytes((await b.readChunk(id,1)).pcm,second),"Duplicate append altered original.");
   return {detail:"Byte-for-byte match; duplicate write rejected without data loss."};
  }))return;
  if(!await step("lock",async()=>{
   await expectFailure(()=>b.begin({sampleRate:44100}),"busy");
   await expectFailure(()=>b.recover(),"busy");
   requireCondition((await b.captureState())?.live===true,"Active capture not protected.");
   return {detail:"Second database connection cannot start or recover an active recording."};
  }))return;
  if(!await step("recovery",async()=>{
   a.close();now+=LEASE_MS+1;
   await expectFailure(()=>b.begin({sampleRate:44100}),"recovery-required");
   const recovered=await b.recover();
   requireCondition(recovered?.status==="interrupted"&&recovered.frames===60000,"Recovery metadata incorrect.");
   requireCondition(sameBytes((await b.readChunk(id,0)).pcm,pcm)&&sameBytes((await b.readChunk(id,1)).pcm,second),"Recovered audio changed.");
   await expectFailure(()=>b.append(id,owner,2,second),"lease");
   const next=await b.begin({sampleRate:44100});
   await b.append(next.manifest.id,next.owner,0,second);await b.finish(next.manifest.id,next.owner);
   requireCondition((await b.list()).length===2,"Recovered recording not retained.");
   return {detail:"Simulated interruption recovered both chunks; stale writer rejected; new recording saved."};
  }))return;
  if(!await step("backup",async()=>{
   const ambient=(await buildOriginalWav(b,id)).blob;
   const profile={version:1,deviceId:"diagnostic-mic",sampleRate:48000,power:Array(1025).fill(1)};
   await b.saveAmbientSample({audio:ambient,profile,capturedAt:now,result:{pass:false,uncertain:false,overridden:true,max:-35}});
   await b.saveVoiceSample({deviceId:profile.deviceId,sampleRate:48000,capturedAt:now,ambientCapturedAt:now,calibration:{status:"good",gainDb:0},result:{levels:[-15]}});
   const plan=await planBackup(b),zip=await buildBackupVolume(b,plan,0),verified=await inspectBackup([zip]);
   requireCondition(verified.records.length===2,"Backup recording count incorrect.");
   requireCondition(sameBytes(await verified.calibration.ambient.audio.arrayBuffer(),await ambient.arrayBuffer()),"Ambient audio changed.");
   requireCondition(verified.calibration.ambient.result.overridden===true&&verified.calibration.voice.calibration.gainDb===0,"Calibration metadata changed.");
   const corrupted=new Uint8Array(await zip.arrayBuffer());corrupted[50]^=1;
   let rejected=false;try{await inspectBackup([new Blob([corrupted])]);}catch{rejected=true;}
   requireCondition(rejected,"Damaged ZIP was accepted.");
   const targetName="alsvoice-storage-diagnostic-"+newLocalId(environment.crypto);
   requireCondition(targetName!==name&&targetName!==DATABASE_NAME,"Unsafe restore database name.");
   names.push(targetName);
   const target=await open({indexedDB:environment.indexedDB,crypto:environment.crypto,name:targetName,clock:()=>now});connections.push(target);
   const result=await restoreBackup(target,verified);
   requireCondition(result.imported===2&&result.historicalSaved===true,"Restore did not commit all data.");
   const restored=(await buildOriginalWav(target,id)).blob;
   requireCondition(sameBytes(await restored.arrayBuffer(),await ambient.arrayBuffer()),"Restored WAV bytes changed.");
   const tests=await target.getCalibrationTests();
   requireCondition(!tests.ambient&&!tests.voice,"Historical calibration became active.");
   const duplicate=await restoreBackup(target,verified);
   requireCondition(duplicate.imported===0&&duplicate.skipped.length===2&&(await target.list()).length===2,"Duplicate restore changed recordings.");
   const original=await target.get(id),copy=await target.addVerifiedWavCopy(id,0,original.chunkCount,"Synthetic copy.wav");
   const duplicateWav=(await buildOriginalWav(target,copy.id)).blob,copyState=(await target.getRecordingStatuses([copy.id]))[copy.id];
   requireCondition(copy.id!==id&&(await target.list()).length===3&&copyState.ranges[0][1]===copy.chunkCount&&sameBytes(await duplicateWav.arrayBuffer(),await restored.arrayBuffer()),"Independent WAV copy failed.");
   requireCondition(sameBytes(await (await buildOriginalWav(target,id)).blob.arrayBuffer(),await restored.arrayBuffer()),"Creating a copy changed the source.");
   return {detail:"ZIP verified; original WAV and ambient bytes matched; historical tests isolated; duplicate imports rejected; independent saved WAV copy matched original."};
  }))return;
  await step("persistence",async()=>{
   const storage=environment.navigator?.storage;
   const estimate=await storageEstimate(storage);
   const available=estimate.available===null?"Capacity estimate unavailable.":Math.round(estimate.available/1048576).toLocaleString()+" MiB estimated available.";
   if(typeof storage?.persist!=="function")return {state:"info",detail:"Optional persistence request not supported. "+available};
   let persistent=false;try{persistent=await storage.persisted?.()===true;}catch{}
   return {state:"info",detail:(persistent?"Persistent storage already granted. ":"Persistence request supported; permission not requested by diagnostics. ")+available};
  });
 }finally{
  skipRemaining();
  for(const db of connections)try{db.close();}catch{}
  if(created){
   await step("cleanup",async()=>{
    for(const name of names){
    requireCondition(name.startsWith("alsvoice-storage-diagnostic-")&&name!==DATABASE_NAME,"Unsafe cleanup refused.");
    await new Promise((resolve,reject)=>{
     const q=environment.indexedDB.deleteDatabase(name);
     q.onsuccess=resolve;q.onerror=()=>reject(q.error);q.onblocked=()=>reject(new Error("Temporary database cleanup blocked. Close this test page."));
    });
    }
    return {detail:"Temporary synthetic databases deleted. Real recordings untouched."};
   });
  }else emit("cleanup","skip","No temporary database was created.");
 }
}

