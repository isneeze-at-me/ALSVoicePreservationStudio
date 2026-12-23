import {recordingStatus,saveFingerprint} from "./recording-status.js?v=save-all-1";
import {deviceWavFilename,planWavParts,WAV_MAX_DATA} from "./wav-export.js?v=clean-wav-name-1";
import {processedFilename} from "./processed-device.js?v=save-all-1";
import {syncAcapelaPackage,syncMessageBankingPackage} from "./acapela-export.js?v=save-all-1";

const sameEntry=async(a,b)=>Boolean(a&&b&&(a===b||typeof a.isSameEntry==="function"&&await a.isSameEntry(b)));
async function currentDeviceFiles(store,record,copy,mp3,root){
 if(!mp3||mp3.filename!==processedFilename(record.title)||!mp3.handle||!Array.isArray(copy.files))return false;
 try{
  const [original,processed]=await Promise.all([root.getDirectoryHandle("Original"),root.getDirectoryHandle("Eleven_Labs")]);
  if(!await sameEntry(processed,mp3.folder))return false;
  if(!await sameEntry(await processed.getFileHandle(mp3.filename),mp3.handle))return false;
  const plan=record.bytes<=WAV_MAX_DATA?[{startChunk:0,endChunk:record.chunkCount,bytes:record.bytes}]:await planWavParts(store,record.id);
  for(let i=0;i<plan.length;i++){
   const range=plan[i],name=deviceWavFilename(record.title,plan.length>1?i+1:undefined);
   const file=copy.files.find(f=>f.filename===name&&f.startChunk===range.startChunk&&f.endChunk===range.endChunk);
   if(!file?.handle||!await sameEntry(original,file.folder))return false;
   const handle=await original.getFileHandle(name);
   if(!await sameEntry(handle,file.handle)||(await handle.getFile()).size!==range.bytes+44)return false;
  }
  return true;
 }catch(e){if(["NotFoundError","NotAllowedError"].includes(e?.name))return false;throw e;}
}
/** A successful filter save is a full save only if the original and new
 * processed file still match the current filename and selected folder.
 * Synchronize both exports (or leave queued transcriptions to the normal
 * background export workflow) before advancing the library's save marker. */
export async function completeFilterSave(store,id,token,{onStatus=()=>{},signal,env=globalThis,syncWav=syncAcapelaPackage,syncMp3=syncMessageBankingPackage}={}){
 if(signal?.aborted)return false;
 const record=await store.get(id),copy=(await store.getRecordingStatuses([id]))[id],mp3=await store.getProcessedDevice(id),root=await store.getSaveFolder();
 if(!record||!recordingStatus(record,copy).saved||copy.processing?.state!=="ready"||copy.processing.token!==token||mp3?.token!==token||!root||await root.queryPermission({mode:"readwrite"})!=="granted")return false;
 if(!await currentDeviceFiles(store,record,copy,mp3,root)||signal?.aborted)return false;
 const fingerprint=saveFingerprint(record,copy.processing);
 const sync=async()=>{
  const a=await syncWav(store,{onStatus,signal}),b=await syncMp3(store,{onStatus,signal});
  return [a,b].every(state=>["saved","current","waiting"].includes(state));
 };
 const complete=env.navigator?.locks?await env.navigator.locks.request("alsvoice-acapela-export",sync):await sync();
 if(!complete||signal?.aborted)return false;
 const latest=await store.get(id),status=(await store.getRecordingStatuses([id]))[id],latestMP3=await store.getProcessedDevice(id),latestRoot=await store.getSaveFolder();
 if(!latest||status?.processing?.state!=="ready"||status.processing.token!==token||latestMP3?.token!==token||saveFingerprint(latest,status.processing)!==fingerprint||!await sameEntry(root,latestRoot)||signal?.aborted)return false;
 // The database checks metadata and the processing/device token again in
 // the same transaction as the marker update, closing the cross-tab race.
 return store.recordFullSaveIfCurrent(id,token,fingerprint);
}
