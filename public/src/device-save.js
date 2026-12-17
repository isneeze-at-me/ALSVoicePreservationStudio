import {buildOriginalWav,planWavParts,wavFilename,WAV_MAX_DATA} from "./wav-export.js";
// The picker must be called from a fresh user gesture. No automatic overwrite,
// server transfer, or claim of verification from an ordinary browser save event.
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
export async function savePreparedWav(blob,filename,env=globalThis){
 if(!canPickFile(env))return "unsupported";
 let handle;
 try{handle=await env.showSaveFilePicker({suggestedName:filename,types:[{description:"WAV audio",accept:{"audio/wav":[".wav"]}}]});}
 catch(e){if(e?.name==="AbortError")return "cancelled";throw e;}
 return writeVerifiedFile(handle,blob);
}
// Shared panel: one bounded WAV part at a time, native anchor always available.
// Preparation is separate from the explicit save gesture for mobile browsers.
export function createDeviceSavePanel({panel,prepare,link,direct,select,status,getStore,env=globalThis}){
 let manifest=null,plan=[],blob=null,filename=null,url=null,job=null,version=0,saving=false;
 function clearPart(){job?.abort();job=null;version++;blob=null;filename=null;link.hidden=true;link.removeAttribute("href");link.removeAttribute("download");direct.hidden=true;if(url)env.URL.revokeObjectURL(url);url=null;}
 function clear(){clearPart();manifest=null;plan=[];panel.hidden=true;select.replaceChildren();status.textContent="";}
 async function preparePart(){
  if(!manifest||saving)return;clearPart();const v=version;job=new AbortController();prepare.disabled=true;status.textContent="Preparing original WAV…";
  try{
   if(!plan.length){plan=manifest.bytes<=WAV_MAX_DATA?[{startChunk:0,endChunk:manifest.chunkCount}]:await planWavParts(getStore(),manifest.id,{signal:job.signal});if(v!==version)return;
    select.replaceChildren();for(let i=0;i<plan.length;i++){const option=document.createElement("option");option.value=String(i);option.textContent="Part "+(i+1)+" of "+plan.length;select.append(option);}select.hidden=plan.length===1;
   }
   const i=Number(select.value)||0;const result=await buildOriginalWav(getStore(),manifest.id,{...plan[i],signal:job.signal});if(v!==version)return;
   blob=result.blob;filename=wavFilename(manifest.title,manifest.id,plan.length>1?i+1:undefined);url=env.URL.createObjectURL(blob);
   link.href=url;link.download=filename;link.hidden=false;direct.hidden=!canPickFile(env);
   status.textContent=plan.length>1?"Save every part to keep the complete recording.":"Original WAV ready to save to your device.";
  }catch(e){if(v===version)status.textContent=e.message||"Could not prepare the audio. The browser copy is unchanged.";}
  finally{if(v===version)prepare.disabled=false;}
 }
 prepare.addEventListener("click",()=>void preparePart());
 select.addEventListener("change",()=>{if(!saving)void preparePart();});
 link.addEventListener("click",()=>{status.textContent="Save requested. Open the saved file on your device to verify it.";});
 direct.addEventListener("click",async()=>{
  if(!blob||saving)return;saving=true;const v=version;direct.disabled=prepare.disabled=select.disabled=true;
  try{const result=await savePreparedWav(blob,filename,env);if(v===version)status.textContent=result==="verified"?"This WAV copy was saved and verified.":result==="cancelled"?"Saving cancelled. The browser copy is unchanged.":"Use Save WAV instead.";}
  catch(e){if(v===version)status.textContent="Could not verify the device copy. Use Save WAV or try again. The browser copy is unchanged.";}
  finally{saving=false;direct.disabled=prepare.disabled=select.disabled=false;}
 });
 return {clear,show(m){clear();manifest=m;panel.hidden=false;select.hidden=true;prepare.disabled=false;status.textContent="Keep a copy outside the browser to protect this recording.";void preparePart();}};
}
