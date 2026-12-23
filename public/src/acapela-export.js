import {buildOriginalWav,wavFilename} from "./wav-export.js?v=acapela-1";
import {zipStore,sha256} from "./zip-store.js?v=acapela-1";
import {md5Blob} from "./md5.js?v=1";
import {writeVerifiedFile} from "./device-save.js?v=audio-folders-1";
export const ACAPELA_FILENAME="ALSVoicePreservationStudio.zip";
const ZIP32_LIMIT=0xffffffff;
function guid(id){return id.replace(/^(........)(....)(....)(....)(............)$/,"$1-$2-$3-$4-$5");}
function timeSpan(frames,rate){const s=Math.floor(frames/rate);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,"0")).join(":");}
export async function acapelaSnapshot(store){
 if(await store.captureState())return {state:"recording"};
 const records=(await store.list()).filter(m=>["completed","interrupted"].includes(m.status)&&m.frames>0).sort((a,b)=>a.id.localeCompare(b.id));
 if(records.some(m=>!m.transcription?.trim()||m.transcriptionState==="pending"))return {state:"waiting",records};
 const statuses=await store.getRecordingStatuses(records.map(m=>m.id));
 const fingerprint=await sha256(new Blob([JSON.stringify(records.map(m=>[m,statuses[m.id]?.processing?.token??null]))]));
 return {state:records.length?"ready":"empty",records,fingerprint};
}
export async function buildAcapelaZip(store,records,{signal}={}){
 const entries=[],messages=[],names=new Set();
 for(const m of records){
  if(signal?.aborted)throw Error("Export cancelled.");
  if(!m.transcription?.trim())throw Error("A recording needs a transcription.");
  let filename=wavFilename(m.title,m.id);
  if(names.has(filename.toLowerCase()))filename="Recording_"+m.id+".wav";
  names.add(filename.toLowerCase());
  const {blob}=await buildOriginalWav(store,m.id,{signal,maxData:ZIP32_LIMIT-36});
  messages.push({Id:guid(m.id),FileName:filename,FileContentMd5:await md5Blob(blob,{signal}),Label:m.transcription,
   TranscribeFileWhenUploaded:false,Transcription:{Text:m.transcription,Source:"user",Verified:m.transcriptionState==="manual"},Tags:[],
   Length:timeSpan(m.frames,m.sampleRate),LastModified:new Date(m.updatedAt).toISOString(),CreatedTime:new Date(m.createdAt).toISOString(),
   LanguageModelId:"8EB8B3B3-3BFB-4B5B-8311-41A83FE82CB7"});
  entries.push({path:filename,blob});
 }
 entries.push({path:"MessageBank.json",blob:new Blob([JSON.stringify({RecordedMessages:messages},null,2)],{type:"application/json"})});
 return zipStore(entries,{limit:ZIP32_LIMIT,signal});
}
const missing=e=>e?.name==="NotFoundError";
export async function syncAcapelaPackage(store,{signal,onStatus=()=>{}}={}){
 const snapshot=await acapelaSnapshot(store);
 if(snapshot.state==="recording")return "recording";
 if(snapshot.state==="waiting"){onStatus("Acapela ZIP: waiting for all transcriptions. Review any empty transcription fields. The previous ZIP is retained until the update is ready.");return "waiting";}
 const root=await store.getSaveFolder();
 if(!root||await root.queryPermission({mode:"readwrite"})!=="granted"){onStatus("Acapela ZIP: choose a save folder to enable automatic updates.");return "permission";}
 const prior=await store.getAcapelaExport();
 if(snapshot.state==="empty"){
  if(prior?.root&&await root.isSameEntry(prior.root)){
   try{const folder=await root.getDirectoryHandle("Acapela");const file=await (await folder.getFileHandle(ACAPELA_FILENAME)).getFile();
    if(file.size===prior.size&&file.lastModified===prior.lastModified)await folder.removeEntry(ACAPELA_FILENAME);
    else {onStatus("Acapela ZIP was changed outside the Studio; it was not deleted.");await store.clearAcapelaExport();return "empty";}
   }catch(e){if(!missing(e))throw e;}
   await store.clearAcapelaExport();
  }
  onStatus("Acapela ZIP: no recordings to export.");return "empty";
 }
 const folder=await root.getDirectoryHandle("Acapela",{create:true});
 if(prior?.fingerprint===snapshot.fingerprint&&await root.isSameEntry(prior.root)){
  try{const file=await (await folder.getFileHandle(ACAPELA_FILENAME)).getFile();if(file.size===prior.size&&file.lastModified===prior.lastModified){onStatus("Acapela ZIP is up to date.");return "current";}}catch(e){if(!missing(e))throw e;}
 }
 onStatus("Creating Acapela ZIP…");
 const blob=await buildAcapelaZip(store,snapshot.records,{signal});
 const latest=await acapelaSnapshot(store),currentRoot=await store.getSaveFolder();
 if(signal?.aborted||latest.state!=="ready"||latest.fingerprint!==snapshot.fingerprint||!currentRoot||!await root.isSameEntry(currentRoot))return "changed";
 const handle=await folder.getFileHandle(ACAPELA_FILENAME,{create:true});
 await writeVerifiedFile(handle,blob);
 const saved=await handle.getFile();
 await store.setAcapelaExport({fingerprint:snapshot.fingerprint,root,size:saved.size,lastModified:saved.lastModified});
 onStatus("Acapela ZIP saved: Acapela/"+ACAPELA_FILENAME);return "saved";
}
