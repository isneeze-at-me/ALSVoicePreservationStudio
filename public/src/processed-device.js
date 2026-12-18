import {writeVerifiedFile,writeNewVerifiedFile,canPickFile,audioSaveFolder} from "./device-save.js?v=audio-folders-1";
import {deviceRecordingTitle} from "./wav-export.js?v=clean-wav-name-1";
import {sha256} from "./zip-store.js";
const missing=e=>e?.name==="NotFoundError";
const safeName=n=>typeof n==="string"&&/^[^/\\]+\.mp3$/i.test(n);
export const processedFilename=title=>deviceRecordingTitle(title)+".mp3";
async function permission(handle){
 if(typeof handle.queryPermission==="function"&&await handle.queryPermission({mode:"readwrite"})!=="granted"&&await handle.requestPermission({mode:"readwrite"})!=="granted")throw Error("Allow access to the saved MP3 and try again.");
}
async function lookup(folder,name){try{return await folder.getFileHandle(name);}catch(e){if(missing(e))return null;throw e;}}
async function matches(handle,prior){return await sha256(await handle.getFile())===prior.sha256;}
export async function saveProcessedDevice({folderSaver,artifact,prior,filename,env=globalThis,replaceOnly=false,automatic=false,rememberedFolder=null}){
 let folder=prior?.folder||null,handle=prior?.handle||null,name=prior?.filename||filename;
 if(!safeName(name))throw Error("Invalid MP3 filename.");
 try{
  if(prior){
   if(replaceOnly||automatic){
    if(typeof (folder||handle)?.queryPermission!=="function"||await (folder||handle).queryPermission({mode:"readwrite"})!=="granted")throw Error("Device MP3 needs save access.");
   }else await permission(folder||handle);
   if(folder){const found=await lookup(folder,name);if(found){if(handle&&typeof found.isSameEntry==="function"&&!await found.isSameEntry(handle))throw Error("Saved MP3 was replaced outside the studio.");handle=found;}else{if(replaceOnly||automatic)throw Error("The previously saved MP3 is missing.");handle=await folder.getFileHandle(name,{create:true});await writeNewVerifiedFile(handle,artifact.blob);return {filename:name,folder,handle,sha256:await sha256(artifact.blob)};}}
   if(!await matches(handle,prior))throw Error("The existing MP3 has changed. It was not overwritten.");
   await writeVerifiedFile(handle,artifact.blob);
  }else{
   if(automatic){
    // An inspection completes asynchronously, so it cannot open a picker or
    // request permission. Write only to a previously approved device folder.
    folder=rememberedFolder;
    if(!folder||typeof folder.queryPermission!=="function"||await folder.queryPermission({mode:"readwrite"})!=="granted")throw Error("Select or allow access to a save folder.");
    folder=await audioSaveFolder(folder,name);
    if(await lookup(folder,name))throw Error("A different MP3 already exists at this location. It was not overwritten.");
    handle=await folder.getFileHandle(name,{create:true});
   }else if(folderSaver?.supported){folder=await folderSaver.ensureFolder();if(!folder)throw Error("Select a save folder.");folder=await audioSaveFolder(folder,name);if(await lookup(folder,name))throw Error("A different MP3 already exists at this location. It was not overwritten.");handle=await folder.getFileHandle(name,{create:true});}
   else if(canPickFile(env)){handle=await env.showSaveFilePicker({suggestedName:name,types:[{description:"MP3 audio",accept:{"audio/mpeg":[".mp3"]}}]});name=handle.name||name;if(!safeName(name))throw Error("Choose an MP3 filename.");}
   else return null;
   await writeNewVerifiedFile(handle,artifact.blob);
  }
  return {filename:name,folder,handle,sha256:await sha256(artifact.blob)};
 }catch(e){if(e?.name==="AbortError")return null;throw e;}
}
export async function deleteProcessedDevice(prior){
 if(!prior)return;
 if(!safeName(prior.filename))throw Error("Invalid saved MP3 filename.");
 const {folder,handle,filename}=prior;await permission(folder||handle);
 const found=folder?await lookup(folder,filename):handle;if(!found)return;
 try{
  if(handle&&typeof found.isSameEntry==="function"&&!await found.isSameEntry(handle))throw Error("Saved MP3 was replaced outside the studio.");
  if(!await matches(found,prior))throw Error("Saved MP3 changed; recording kept.");
  if(folder){await folder.removeEntry(filename);if(await lookup(folder,filename))throw Error("Could not remove saved MP3.");}
  else if(typeof found.remove==="function"){await found.remove();try{await found.getFile();throw Error("Could not remove saved MP3.");}catch(e){if(!missing(e))throw e;}}
  else throw Error("This browser cannot remove the saved MP3. Recording kept.");
 }catch(e){if(!missing(e))throw e;}
}
