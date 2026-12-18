import {verifySavedBlob} from "./device-save.js?v=clean-wav-name-1";
import {buildOriginalWav,planWavParts,wavFilename,WAV_MAX_DATA} from "./wav-export.js";
import {isVerifiedRange} from "./recording-status.js?v=device-delete-1";

const missing=e=>e?.name==="NotFoundError";
const safeName=name=>typeof name==="string"&&/^[^/\\]+\.wav$/i.test(name);
const manual=()=>Error("Saved file could not be located or removed. Your recording was kept. Delete the file on your device, or use Delete from My Recordings only.");
async function permit(handle){
 if(typeof handle.queryPermission==="function"&&await handle.queryPermission({mode:"readwrite"})!=="granted"){
  if(typeof handle.requestPermission!=="function"||await handle.requestPermission({mode:"readwrite"})!=="granted")throw manual();
 }
}
async function lookup(folder,name){try{return await folder.getFileHandle(name);}catch(e){if(missing(e))return null;throw e;}}
export function hasDeviceCopy(copy){return Boolean(copy?.ranges?.length||copy?.files?.length);}

// Legacy folder saves used the recording ID and optionally a random suffix.
// Do not match a duplicate's name by the original recording's ID.
export function legacyWavMatches(name,m,index){
 const idSuffix=wavFilename("recording",m.id,index).slice("recording".length,-4);
 return safeName(name)&&new RegExp(idSuffix+"(?:_[a-f0-9]{24})?\\.wav$","i").test(name);
}

// The caller confirms deletion first. Never search recursively or touch ZIPs,
// unrelated names, changed audio, or files in a different remembered folder.
export async function deleteDeviceWavs({store,record,copy,folderSaver,env=globalThis}){
 if(!hasDeviceCopy(copy))return 0;
 const files=Array.isArray(copy.files)?copy.files:[];
 // Request access before lengthy WAV reconstruction, while the click is fresh.
 const covered=files.map(f=>[f.startChunk,f.endChunk]).sort((a,b)=>a[0]-b[0]).reduce((acc,r)=>{const last=acc.at(-1);if(last&&r[0]<=last[1])last[1]=Math.max(last[1],r[1]);else acc.push([...r]);return acc;},[]);
 const legacyNeeded=(copy.ranges||[]).some(([start,end])=>!isVerifiedRange({ranges:covered},start,end));
 let legacyFolder=null;
 if(legacyNeeded){
  if(!folderSaver.supported)throw manual();
  legacyFolder=await folderSaver.ensureFolder();
  if(!legacyFolder||typeof legacyFolder.removeEntry!=="function")throw manual();
 }
 for(const f of files){
  if(!safeName(f.filename))throw manual();
  const access=f.folder||f.handle;if(!access)throw manual();
  await permit(access);
  if(f.folder?typeof f.folder.removeEntry!=="function":typeof f.handle.remove!=="function")throw manual();
 }
 async function run(){
  const targets=[];
  const expected=async(startChunk,endChunk)=>(await buildOriginalWav(store,record.id,{startChunk,endChunk})).blob;
  // Check every target before removing any file. If a known entry has already
  // disappeared, it is no longer present at its saved location.
  for(const f of files){
   const handle=f.folder?await lookup(f.folder,f.filename):f.handle;
   if(!handle)continue;
   if(f.folder&&f.handle&&typeof handle.isSameEntry==="function"&&!await handle.isSameEntry(f.handle))throw manual();
   const blob=await expected(f.startChunk,f.endChunk);
   try{await verifySavedBlob(handle,blob);}catch(e){if(missing(e))continue;throw Error("The saved WAV has changed. No recording was deleted.");}
   targets.push({...f,handle});
  }
  if(legacyNeeded){
   const plan=record.bytes<=WAV_MAX_DATA?[{startChunk:0,endChunk:record.chunkCount}]:await planWavParts(store,record.id);
   for(let i=0;i<plan.length;i++){
    const range=plan[i];
    if(!isVerifiedRange(copy,range.startChunk,range.endChunk)||isVerifiedRange({ranges:covered},range.startChunk,range.endChunk))continue;
    const names=[];
    if(copy.filename&&safeName(copy.filename))names.push(copy.filename);
    else if(typeof legacyFolder.keys==="function")for await(const name of legacyFolder.keys())if(legacyWavMatches(name,record,plan.length>1?i+1:undefined))names.push(name);
    // An ambiguous legacy match requires manual removal; don't guess.
    if(names.length!==1)throw manual();
    const handle=await lookup(legacyFolder,names[0]);if(!handle)throw manual();
    const blob=await expected(range.startChunk,range.endChunk);
    await verifySavedBlob(handle,blob);
    targets.push({folder:legacyFolder,filename:names[0],handle,...range});
    covered.push([range.startChunk,range.endChunk]);
   }
  }
  if(legacyNeeded){
   for(const [start,end] of copy.ranges){
    let pos=start;for(const [a,b] of covered.sort((a,b)=>a[0]-b[0]))if(a<=pos&&b>pos)pos=b;
    if(pos<end)throw manual();
   }
  }
  let removed=0;
  for(const t of targets){
   try{
    const latest=t.folder?await lookup(t.folder,t.filename):t.handle;if(!latest)continue;
    if(typeof latest.isSameEntry==="function"&&!await latest.isSameEntry(t.handle))throw manual();
    await verifySavedBlob(latest,await expected(t.startChunk,t.endChunk));
    if(t.folder){await t.folder.removeEntry(t.filename);if(await lookup(t.folder,t.filename))throw manual();}
    else{await t.handle.remove();try{await t.handle.getFile();throw manual();}catch(e){if(!missing(e))throw e;}}
    removed++;
   }catch(e){if(missing(e))continue;throw Error("Could not remove every saved WAV. Your recording was kept. Check the save folder and retry.");}
  }
  return removed;
 }
 const locks=env.navigator?.locks;
 return locks?locks.request("alsvoice-wav-save",run):run();
}
