import {openRecordingStore} from "./recording-storage.js?v=folder-1";
import {createFolderSaver,writeVerifiedFile,canPickFile} from "./device-save.js?v=zip-1";
import {planBackup,buildBackupVolume,backupFilename} from "./backup.js";
const $=id=>document.getElementById(id),status=$("backup-status"),prepare=$("backup-prepare"),pick=$("backup-part"),save=$("backup-save"),native=$("backup-native"),alternate=$("backup-alternate"),cancel=$("backup-cancel");
let db=null,plan=null,blob=null,url=null,controller=null,busy=false,closed=false,index=0,results=[];
const folder=createFolderSaver(()=>db);
function release(){blob=null;if(url)URL.revokeObjectURL(url);url=null;save.hidden=native.hidden=alternate.hidden=true;native.removeAttribute("href");native.removeAttribute("download");}
function controls(state){busy=state;prepare.disabled=pick.disabled=save.disabled=alternate.disabled=state;cancel.hidden=!state||!controller;}
function settings(){try{return JSON.parse(localStorage.getItem("alsvoice-appearance-v1")||"null");}catch{return null;}}
function showResults(){const verified=results.filter(x=>x==="verified").length,requested=results.filter(x=>x==="requested").length;$("backup-results").textContent=plan?verified+" of "+plan.volumes.length+" parts verified on your device"+(requested?"; "+requested+" requested — check your files.":"."):"";}
async function build(){
 release();if(!plan||!db||closed)return;index=Number(pick.value);controller=new AbortController();controls(true);
 try{status.textContent="Preparing ZIP part "+(index+1)+"…";const result=await buildBackupVolume(db,plan,index,{signal:controller.signal,onProgress:title=>{status.textContent="Preparing "+title+"…";}});if(closed)return;blob=result;url=URL.createObjectURL(blob);native.href=url;native.download=backupFilename(plan,index);save.hidden=!folder.supported;native.hidden=folder.supported;alternate.hidden=!(folder.supported&&canPickFile());status.textContent="ZIP part "+(index+1)+" of "+plan.volumes.length+" is ready. Save it to your device.";}
 catch(e){if(!closed)status.textContent=e.message||"Could not prepare ZIP. Your browser recordings are unchanged.";}
 finally{controller=null;controls(false);}
}
prepare.addEventListener("click",async()=>{
 if(busy||closed||!db)return;release();plan=null;results=[];pick.hidden=$("backup-part-label").hidden=true;showResults();controller=new AbortController();controls(true);status.textContent="Checking recordings and microphone tests…";
 try{plan=await planBackup(db,{signal:controller.signal,appearance:settings(),onProgress:title=>{status.textContent="Checking "+title+"…";}});if(closed)return;pick.replaceChildren();plan.volumes.forEach((_,i)=>{const option=document.createElement("option");option.value=String(i);option.textContent="Part "+(i+1)+" of "+plan.volumes.length;pick.append(option);});pick.hidden=$("backup-part-label").hidden=plan.volumes.length===1;showResults();}
 catch(e){if(!closed)status.textContent=e.message||"Could not prepare backup.";}
 finally{controller=null;controls(false);}
 if(plan&&!closed)await build();
});
pick.addEventListener("change",()=>{if(!busy)void build();});
cancel.addEventListener("click",()=>controller?.abort());
function mark(result){results[index]=result;showResults();if(result==="verified"&&results.filter(x=>x==="verified").length===plan.volumes.length)status.textContent="All ZIP parts saved and verified. Keep a second copy somewhere safe.";else if(result==="verified")status.textContent="This ZIP part was saved and verified. Save every remaining part.";else status.textContent="Save requested. Check that this ZIP is on your device and opens correctly. Save every part.";}
save.addEventListener("click",async()=>{
 if(!blob||busy||closed)return;controls(true);
 try{const result=await folder.save(blob,backupFilename(plan,index));if(closed)return;if(result==="verified")mark(result);else{status.textContent=result==="cancelled"?"Saving cancelled. Your browser recordings are unchanged.":"Folder access is needed. Try again or use another save option.";native.hidden=false;}}
 catch{if(!closed){status.textContent="Folder save could not be verified. Try another save option. Your browser recordings are unchanged.";native.hidden=false;}}
 finally{controls(false);}
});
alternate.addEventListener("click",async()=>{
 if(!blob||busy||closed)return;controls(true);
 try{const handle=await window.showSaveFilePicker({suggestedName:backupFilename(plan,index),types:[{description:"ZIP archive",accept:{"application/zip":[".zip"]}}]});await writeVerifiedFile(handle,blob);if(!closed)mark("verified");}
 catch(e){if(!closed){status.textContent=e?.name==="AbortError"?"Saving cancelled.":"File save could not be verified. Try again or use the alternative.";native.hidden=false;}}
 finally{controls(false);}
});
native.addEventListener("click",e=>{if(!blob||busy||closed){e.preventDefault();return;}if(results[index]!=="verified")mark("requested");});
async function load(){prepare.disabled=true;try{db=await openRecordingStore({onVersionChange:()=>{controller?.abort();db=null;release();prepare.disabled=true;status.textContent="Storage changed. Reload this page.";}});if(closed){db.close();return;}await folder.load();prepare.disabled=false;status.textContent="Ready to prepare a backup.";}catch{status.textContent="Cannot open local storage.";}}
window.addEventListener("pagehide",()=>{closed=true;controller?.abort();release();db?.close();db=null;});
window.addEventListener("pageshow",e=>{if(e.persisted)window.location.reload();});
void load();
