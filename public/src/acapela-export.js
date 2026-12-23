import {normalizeCategories} from "./categories.js?v=1";
import {wavHeader,wavFilename} from "./wav-export.js?v=acapela-1";
import {zipStore,sha256} from "./zip-store.js?v=acapela-1";
import {md5Blob} from "./md5.js?v=1";
import {encodePreview} from "./processing-engine.js?v=preserve-pauses-1";
import {writeVerifiedFile} from "./device-save.js?v=save-all-1";
export const ACAPELA_FILENAME="ALSVoicePreservationStudio.zip";
const ZIP32_LIMIT=0xffffffff;
const EXPORT_VERSION="processed-mono-wav-categories-1";
function guid(id){return id.replace(/^(........)(....)(....)(....)(............)$/,"$1-$2-$3-$4-$5");}
function timeSpan(frames,rate){const s=Math.floor(frames/rate);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,"0")).join(":");}
export async function acapelaSnapshot(store){
 if(await store.captureState())return {state:"recording"};
 const records=(await store.list()).filter(m=>["completed","interrupted"].includes(m.status)&&m.frames>0).sort((a,b)=>a.id.localeCompare(b.id));
 if(records.some(m=>!m.transcription?.trim()||m.transcriptionState==="pending"))return {state:"waiting",records};
 const statuses=await store.getRecordingStatuses(records.map(m=>m.id));
 if(records.some(m=>statuses[m.id]?.processing?.state!=="ready"||!statuses[m.id]?.processing?.token))return {state:"waiting",records};
 const fingerprint=await sha256(new Blob([JSON.stringify([EXPORT_VERSION,records.map(m=>[m,statuses[m.id]?.processing?.token??null])])]));
 return {state:records.length?"ready":"empty",records:records.map(m=>({...m,processingToken:statuses[m.id]?.processing?.token})),fingerprint};
}
async function decodeMp3(blob,rate){
 const Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
 if(!Offline)throw Error("This browser cannot convert existing processed MP3 recordings to WAV.");
 return new Offline(1,1,rate).decodeAudioData(await blob.arrayBuffer());
}
export async function processedMonoWav(store,record,{signal,decode=decodeMp3}={}){
 const check=()=>{if(signal?.aborted)throw Error("Export cancelled.");};check();
 const pcm=await store.getProcessedWav(record.id);check();
 if(pcm){
  if(pcm.token!==record.processingToken)throw Error("Processing changed. Waiting for the current audio.");
  const header=new Uint8Array(wavHeader(pcm.sampleRate,pcm.frames*2)),actual=new Uint8Array(await pcm.blob.slice(0,44).arrayBuffer());
  if(pcm.frames<1||pcm.blob.size!==44+pcm.frames*2||actual.length!==44||actual.some((v,i)=>v!==header[i]))throw Error("Invalid processed mono WAV.");
  return pcm;
 }
 // Older recordings only stored their processed MP3. Decode the committed
 // derivative, not the original, and export standard 16-bit mono PCM.
 const mp3=await store.getProcessedAudio(record.id);check();
 if(!mp3||mp3.token!==record.processingToken)throw Error("Current processed audio is unavailable. Reprocess this recording.");
 const audio=await decode(mp3.blob,mp3.sampleRate);check();
 if(audio.sampleRate!==mp3.sampleRate||!audio.numberOfChannels||!audio.length)throw Error("Unable to decode processed audio.");
 const frames=Math.min(audio.length,mp3.frames),samples=new Float32Array(frames);
 for(let ch=0;ch<audio.numberOfChannels;ch++){
  const data=audio.getChannelData(ch);for(let i=0;i<frames;i++)samples[i]+=data[i]/audio.numberOfChannels;
 }
 check();return {blob:encodePreview(samples,audio.sampleRate),frames,sampleRate:audio.sampleRate};
}
export async function buildAcapelaZip(store,records,{signal,decode,format="wav"}={}){
 const entries=[],messages=[],names=new Set();
 for(const m of records){
  if(signal?.aborted)throw Error("Export cancelled.");
  if(!m.transcription?.trim())throw Error("A recording needs a transcription.");
  let filename=wavFilename(m.title,m.id).replace(/\.wav$/i,"."+format);
  if(names.has(filename.toLowerCase()))filename="Recording_"+m.id+"."+format;
  names.add(filename.toLowerCase());
  const audio=format==="mp3"?await store.getProcessedAudio(m.id):await processedMonoWav(store,m,{signal,decode});
  if(!audio||format==="mp3"&&(audio.token!==m.processingToken||audio.bitrate!==192))throw Error("Current 192 kbps MP3 is unavailable.");
  const {blob,frames,sampleRate}=audio;
  messages.push({Id:guid(m.id),FileName:filename,FileContentMd5:await md5Blob(blob,{signal}),Label:m.transcription,
   TranscribeFileWhenUploaded:false,Transcription:{Text:m.transcription,Source:"user",Verified:m.transcriptionState==="manual"},Tags:normalizeCategories(m.categories??[]).map(Name=>({Name})),
   Length:timeSpan(frames,sampleRate),LastModified:new Date(m.updatedAt).toISOString(),CreatedTime:new Date(m.createdAt).toISOString(),
   LanguageModelId:"8EB8B3B3-3BFB-4B5B-8311-41A83FE82CB7"});
  entries.push({path:filename,blob});
 }
 entries.push({path:"MessageBank.json",blob:new Blob([JSON.stringify({RecordedMessages:messages},null,2)],{type:"application/json"})});
 return zipStore(entries,{limit:ZIP32_LIMIT,signal});
}
const missing=e=>e?.name==="NotFoundError";
export async function syncAcapelaPackage(store,{signal,onStatus=()=>{},format="wav"}={}){
 const message=format==="mp3",directory=message?"Message_Banking":"Acapela",label=message?"Message Banking":"Acapela";
 const get=()=>message?store.getMessageBankingExport():store.getAcapelaExport(),set=value=>message?store.setMessageBankingExport(value):store.setAcapelaExport(value),clear=()=>message?store.clearMessageBankingExport():store.clearAcapelaExport();
 const snapshot=await acapelaSnapshot(store);
 if(snapshot.state==="recording")return "recording";
 if(snapshot.state==="waiting")return "waiting";
 const root=await store.getSaveFolder();
 if(!root||await root.queryPermission({mode:"readwrite"})!=="granted")return "permission";
 const prior=await get();
 if(snapshot.state==="empty"){
  if(prior?.root&&await root.isSameEntry(prior.root)){
   try{const folder=await root.getDirectoryHandle(directory);const file=await (await folder.getFileHandle(ACAPELA_FILENAME)).getFile();
    if(file.size===prior.size&&file.lastModified===prior.lastModified)await folder.removeEntry(ACAPELA_FILENAME);
    else {onStatus(label+" ZIP was changed outside the Studio; it was not deleted.");await clear();return "empty";}
   }catch(e){if(!missing(e))throw e;}
   await clear();
  }
  return "empty";
 }
 const folder=await root.getDirectoryHandle(directory,{create:true});
 if(prior?.fingerprint===snapshot.fingerprint&&await root.isSameEntry(prior.root)){
  try{const file=await (await folder.getFileHandle(ACAPELA_FILENAME)).getFile();if(file.size===prior.size&&file.lastModified===prior.lastModified){return "current";}}catch(e){if(!missing(e))throw e;}
 }
 onStatus("Saving "+label+" ZIP…");
 try{
 const blob=await buildAcapelaZip(store,snapshot.records,{signal,format});
 const latest=await acapelaSnapshot(store),currentRoot=await store.getSaveFolder();
 if(signal?.aborted||latest.state!=="ready"||latest.fingerprint!==snapshot.fingerprint||!currentRoot||!await root.isSameEntry(currentRoot))return "changed";
 const handle=await folder.getFileHandle(ACAPELA_FILENAME,{create:true});
 await writeVerifiedFile(handle,blob);
 const saved=await handle.getFile();
 await set({fingerprint:snapshot.fingerprint,root,size:saved.size,lastModified:saved.lastModified});
 return "saved";
 }finally{onStatus("");}
}

export const syncMessageBankingPackage=(store,options={})=>syncAcapelaPackage(store,{...options,format:"mp3"});
