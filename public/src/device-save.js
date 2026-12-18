import {isVerifiedRange} from "./recording-status.js?v=duplicate-save-1";
import {buildOriginalWav,planWavParts,wavFilename,deviceWavFilename,deviceRecordingTitle,WAV_MAX_DATA} from "./wav-export.js?v=clean-wav-name-1";
// The picker must be called from a fresh user gesture. No automatic overwrite,
// server transfer, or claim of verification from an ordinary browser save event.
// Folder selection always remembers the parent. Create audio-type folders
// below it, keeping ZIP backups in a separate Backup folder.
export async function audioSaveFolder(root,filename){
 const subfolder=/\.wav$/i.test(filename)?"Original":/\.mp3$/i.test(filename)?"Processed":/\.zip$/i.test(filename)?"Backup":null;
 return subfolder?root.getDirectoryHandle(subfolder,{create:true}):root;
}
export function canPickFile(env=globalThis){return typeof env.showSaveFilePicker==="function";}
export async function verifySavedBlob(handle,blob){
 const file=await handle.getFile();
 if(file.size!==blob.size)throw Error("Saved file size does not match.");
 const step=1024*1024;
 for(let offset=0;offset<blob.size;offset+=step){
  const [a,b]=await Promise.all([file.slice(offset,offset+step).arrayBuffer(),blob.slice(offset,offset+step).arrayBuffer()]);
  const x=new Uint8Array(a),y=new Uint8Array(b);
  if(x.length!==y.length||x.some((v,i)=>v!==y[i]))throw Error("Saved file contents do not match.");
 }
 return true;
}
export async function writeVerifiedFile(handle,blob){
 const writer=await handle.createWritable();
 try{await writer.write(blob);await writer.close();}
 catch(e){try{await writer.abort();}catch{}throw e;}
 await verifySavedBlob(handle,blob);
 return "verified";
}
export async function writeNewVerifiedFile(handle,blob){
 const existing=await handle.getFile();
 if(existing.size!==0)throw Error("A file already exists at that location. Choose a new file name.");
 return writeVerifiedFile(handle,blob);
}
export async function savePreparedFile(blob,filename,env=globalThis){
 if(!canPickFile(env))return "unsupported";
 let handle;
 try{handle=await env.showSaveFilePicker({suggestedName:filename,types:/\.zip$/i.test(filename)?[{description:"ZIP archive",accept:{"application/zip":[".zip"]}}]:/\.mp3$/i.test(filename)?[{description:"MP3 audio",accept:{"audio/mpeg":[".mp3"]}}]:[{description:"WAV audio",accept:{"audio/wav":[".wav"]}}]});}
 catch(e){if(e?.name==="AbortError")return "cancelled";throw e;}
 return writeNewVerifiedFile(handle,blob);
}
export const savePreparedWav=savePreparedFile;
export function canVerifySave(folder,env=globalThis){return folder.supported||canPickFile(env);}
export function saveToDevice(folder,blob,filename,env=globalThis){return folder.supported?folder.save(blob,filename):savePreparedFile(blob,filename,env);}
// Only WAV saves use this workflow. ZIP backup sets retain independent naming.
// Strip only the generated recording-ID suffix and any previous copy suffix.
export function wavCopyBase(filename,sourceId){
 const stem=filename.slice(0,-4),part=stem.match(/_part_\d+$/)?.[0]||"";
 let base=part?stem.slice(0,-part.length):stem;
 const idSuffix=wavFilename("recording",sourceId).slice("recording".length,-4);
 if(base.endsWith(idSuffix))base=base.slice(0,-idSuffix.length);
 // Older versions included the source ID and a random suffix in copy titles.
 base=base.replace(/_[a-f0-9]{8}_copy_[a-f0-9]{24}$/i,"").replace(/_copy_(?:\d+|[a-f0-9]{24})$/i,"");
 return (base||"Recording")+part;
}
export function numberedWavFilename(filename,sourceId,number){
 const suffix="_copy_"+number;
 return deviceRecordingTitle(wavCopyBase(filename,sourceId),{maxLength:160-suffix.length,maxBytes:230-suffix.length})+suffix+".wav";
}
export async function existingWavFile(target,filename,sourceId){
 const stem=filename.slice(0,-4),part=stem.match(/_part_\d+$/)?.[0]||"";
 const idSuffix=wavFilename("recording",sourceId).slice("recording".length,-4)+part;
 const legacyPattern=new RegExp(idSuffix+"(?:_[a-f0-9]{24})?\\.wav$","i");
 try{await target.getFileHandle(filename);return true;}catch(e){if(e?.name!=="NotFoundError")throw e;}
 // Recognize older unique filenames and subsequent confirmed copies.
 if(typeof target.keys==="function")for await(const name of target.keys()){
  if(typeof name!=="string")continue;
  if(sourceId&&legacyPattern.test(name))return true;
  const copyPrefix=wavCopyBase(filename,sourceId)+"_copy_";
  if(name.startsWith(copyPrefix)&&/^\d+\.wav$/i.test(name.slice(copyPrefix.length)))return true;
  if(!name.startsWith(stem+"_"))continue;
  if(/^(?:copy_)?[a-f0-9]{24}\.wav$/i.test(name.slice(stem.length+1)))return true;
 }
 return false;
}
export function confirmNativeWav(copy,range,requested,env=globalThis){
 const key=range.id+":"+range.startChunk+":"+range.endChunk;
 if((requested.has(key)||isVerifiedRange(copy,range.startChunk,range.endChunk))&&!env.confirm("A copy of this WAV may already be saved. Save another copy?"))return false;
 requested.add(key);return true;
}
export async function saveRecordingWav({folder,blob,filename,store,range,copy,env=globalThis}){
 const confirmDuplicate=()=>env.confirm("A file with this name already exists, or this recording was previously saved. Save another copy and add it to My Recordings?");
 let result;
 if(folder.supported)result=await folder.saveWav(blob,filename,{checkPrevious:async()=>{
  const latest=await store.getRecordingStatuses([range.id]);return isVerifiedRange(latest[range.id],range.startChunk,range.endChunk);
 },confirmDuplicate,sourceId:range.id});
 else if(canPickFile(env)){
  const duplicate=isVerifiedRange(copy,range.startChunk,range.endChunk);
  if(duplicate&&!confirmDuplicate())return {result:"cancelled"};
  const name=duplicate?numberedWavFilename(filename,range.id,1):filename;
  let handle;try{handle=await env.showSaveFilePicker({suggestedName:name,types:[{description:"WAV audio",accept:{"audio/wav":[".wav"]}}]});}catch(e){if(e?.name==="AbortError")return {result:"cancelled"};throw e;}
  if((await handle.getFile()).size!==0)return {result:"existing"};
  await writeNewVerifiedFile(handle,blob);result={result:"verified",duplicate,filename:handle.name||name,handle};
 }else return {result:"unsupported"};
 if(result.result!=="verified")return result;
 try{
  if(result.duplicate)result.recording=await store.addVerifiedWavCopy(range.id,range.startChunk,range.endChunk,result.filename,{filename:result.filename,folder:result.folder,handle:result.handle});
  else result.copy=await store.recordVerifiedWav(range.id,range.startChunk,range.endChunk,{filename:result.filename,folder:result.folder,handle:result.handle});
 }catch{result.statusWarning=true;}
 return result;
}
// Load permission state before the Save gesture, so the picker can run immediately.
export function createFolderSaver(getStore,env=globalThis){
 let folder=null,permission="unknown",generation=0;
 const supported=typeof env.showDirectoryPicker==="function";
 async function load(){
  const v=++generation;let found=null,state="unknown";
  try{found=await getStore()?.getSaveFolder();if(found)state=await found.queryPermission({mode:"readwrite"});}catch{}
  if(v===generation){folder=found;permission=state;}
 }
 async function choose(){
  const chosen=await env.showDirectoryPicker({mode:"readwrite",id:"alsvoice-save",...(folder?{startIn:folder}:{})});
  folder=chosen;permission="granted";generation++;
  try{await getStore()?.setSaveFolder(chosen);}catch{/* current session still usable */}
  return chosen;
 }
 async function ensureFolder(){
  if(!supported)return null;
  if(!folder||permission==="denied")return choose();
  if(permission!=="granted"){
   const result=await folder.requestPermission({mode:"readwrite"});permission=result;
   if(result!=="granted"){folder=null;permission="unknown";if(env.navigator?.userActivation?.isActive===false)return null;return choose();}
  }
  return folder;
 }
 async function forget(){await getStore()?.clearSaveFolder();generation++;folder=null;permission="unknown";}
 async function save(blob,filename){
  if(!supported)return "unsupported";
  try{
   const root=await ensureFolder();
   if(!root)return "permission-required";
   const target=await audioSaveFolder(root,filename);
   // Random suffix avoids collisions across tabs and repeated saves. Never
   // intentionally overwrite a preexisting file; retry if a name exists.
   const extension=/\.zip$/i.test(filename)?".zip":/\.mp3$/i.test(filename)?".mp3":".wav";
   const stem=filename.slice(0,-extension.length);
   let name;
   for(let i=0;i<8;i++){
    const random=Array.from(env.crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,"0")).join("");
    name=stem+"_"+random+extension;
    try{await target.getFileHandle(name);continue;}catch(e){if(e?.name!=="NotFoundError")throw e;break;}
   }
   // Check again; API has no exclusive create primitive, random names minimize race.
   try{await target.getFileHandle(name);throw Error("File name already exists.");}catch(e){if(e?.name!=="NotFoundError")throw e;}
   const handle=await target.getFileHandle(name,{create:true});
   await writeNewVerifiedFile(handle,blob);
   return "verified";
  }catch(e){if(e?.name==="AbortError")return "cancelled";if(e?.name==="NotAllowedError"||e?.name==="NotFoundError"){permission="unknown";folder=null;return "permission-required";}throw e;}
 }
 async function saveWav(blob,filename,{checkPrevious,confirmDuplicate,sourceId}){
  try{
   const root=await ensureFolder();if(!root)return {result:"permission-required"};
   const target=await audioSaveFolder(root,filename);
   async function saveUnique(){
    const duplicate=await checkPrevious()||await existingWavFile(target,filename,sourceId);
    if(duplicate&&!confirmDuplicate())return {result:"cancelled"};
    // First saves use the exact prepared title. Number only confirmed extra copies.
    for(let attempt=1;attempt<=(duplicate?100000:1);attempt++){
     const name=duplicate?numberedWavFilename(filename,sourceId,attempt):filename;
     try{await target.getFileHandle(name);continue;}catch(e){if(e?.name!=="NotFoundError")throw e;}
     const handle=await target.getFileHandle(name,{create:true});await writeNewVerifiedFile(handle,blob);
     return {result:"verified",duplicate,filename:name,folder:target,handle};
    }
    throw Error("Could not choose an unused file name.");
   }
   // Serialize filename allocation and verified writes across studio tabs when available.
   const locks=env.navigator?.locks;
   return await (locks?locks.request("alsvoice-wav-save",saveUnique):saveUnique());
  }catch(e){if(e?.name==="AbortError")return {result:"cancelled"};if(e?.name==="NotAllowedError"||e?.name==="NotFoundError"){permission="unknown";folder=null;return {result:"permission-required"};}throw e;}
 }
 return {supported,load,save,saveWav,choose,ensureFolder,forget,info:()=>({name:folder?.name||null,permission})};
}
// Shared panel: one bounded WAV part at a time, native anchor always available.
// Preparation is separate from the explicit save gesture for mobile browsers.
export function createDeviceSavePanel({panel,prepare,link,select,status,getStore,env=globalThis}){
 const folderSaver=createFolderSaver(getStore,env);
 const requested=new Set();
 let manifest=null,plan=[],blob=null,filename=null,knownCopy=null,verifiedRange=null,url=null,job=null,version=0,saving=false,nativeFallback=false;
 function clearPart(){job?.abort();job=null;version++;blob=null;filename=null;verifiedRange=null;nativeFallback=false;link.textContent="Save WAV";link.hidden=true;link.removeAttribute("href");link.removeAttribute("download");if(url)env.URL.revokeObjectURL(url);url=null;}
 function clear(){clearPart();manifest=null;plan=[];panel.hidden=true;select.replaceChildren();status.textContent="";}
 async function preparePart(){
  if(!manifest||saving)return;clearPart();const v=version;job=new AbortController();prepare.disabled=true;status.textContent="Preparing original WAV…";
  try{
   if(!plan.length){plan=manifest.bytes<=WAV_MAX_DATA?[{startChunk:0,endChunk:manifest.chunkCount}]:await planWavParts(getStore(),manifest.id,{signal:job.signal});if(v!==version)return;
    select.replaceChildren();for(let i=0;i<plan.length;i++){const option=document.createElement("option");option.value=String(i);option.textContent="Part "+(i+1)+" of "+plan.length;select.append(option);}select.hidden=plan.length===1;
   }
   const copies=await getStore().getRecordingStatuses([manifest.id]);if(v!==version)return;knownCopy=copies[manifest.id];const i=Number(select.value)||0;const result=await buildOriginalWav(getStore(),manifest.id,{...plan[i],signal:job.signal});if(v!==version)return;
   blob=result.blob;verifiedRange={id:manifest.id,startChunk:result.startChunk,endChunk:result.endChunk};filename=deviceWavFilename(manifest.title,plan.length>1?i+1:undefined);url=env.URL.createObjectURL(blob);
   link.href=url;link.download=filename;link.hidden=false;
   status.textContent=plan.length>1?"Save every part to keep the complete recording.":"Original WAV ready to save to your device.";
  }catch(e){if(v===version)status.textContent=e.message||"Could not prepare the audio. The browser copy is unchanged.";}
  finally{if(v===version)prepare.disabled=false;}
 }
 prepare.addEventListener("click",()=>void preparePart());
 select.addEventListener("change",()=>{if(!saving)void preparePart();});
 link.addEventListener("click",async event=>{
  if(!blob||saving){event.preventDefault();return;}
  if(!canVerifySave(folderSaver,env)||nativeFallback){if(!confirmNativeWav(knownCopy,verifiedRange,requested,env)){event.preventDefault();status.textContent="Saving cancelled.";return;}status.textContent="Save requested. Open the saved file on your device to verify it.";return;}
  event.preventDefault();if(!blob||saving)return;saving=true;const v=version;prepare.disabled=select.disabled=true;
  try{const outcome=await saveRecordingWav({folder:folderSaver,blob,filename,store:getStore(),range:verifiedRange,copy:knownCopy,env});if(v===version){if(outcome.copy)knownCopy=outcome.copy;status.textContent=outcome.result==="verified"?outcome.statusWarning?"WAV saved and verified, but My Recordings could not be updated.":outcome.duplicate?"Extra WAV saved and added to My Recordings.":"WAV saved and verified on your device.":outcome.result==="cancelled"?"Saving cancelled. The browser copy is unchanged.":outcome.result==="existing"?"That file already exists. Choose a different name on your next Save.":"Folder access is needed. Select Save WAV again to choose a location.";}}
  catch(e){if(v===version){status.textContent="Could not verify the file. Your browser copy is unchanged. Select Save WAV again to use your browser’s normal save option.";nativeFallback=true;link.textContent="Save WAV to Device";}}
  finally{saving=false;prepare.disabled=select.disabled=false;}
 });
 return {clear,loadFolder:()=>folderSaver.load(),show(m){clear();manifest=m;panel.hidden=false;select.hidden=true;prepare.disabled=true;status.textContent="Preparing original WAV…";const v=version;void folderSaver.load().then(()=>{if(v===version)void preparePart();});}};
}


