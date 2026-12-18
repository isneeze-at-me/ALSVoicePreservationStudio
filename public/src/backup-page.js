import {openRecordingStore} from "./recording-storage.js?v=backup-management-1";
import {createFolderSaver,writeNewVerifiedFile,canPickFile} from "./device-save.js?v=security-1";
import {planBackup,buildBackupVolume,backupFilename} from "./backup.js?v=security-1";
import {readAppearance,refreshBackupStatus} from "./backup-history.js";
const $=id=>document.getElementById(id),status=$("backup-status"),prepare=$("backup-prepare"),pick=$("backup-part"),save=$("backup-save"),native=$("backup-native"),alternate=$("backup-alternate"),cancel=$("backup-cancel"),all=$("backup-save-all"),choose=$("backup-choose-folder"),forget=$("backup-forget-folder"),folderLabel=$("backup-folder-status"),partPrepare=$("backup-part-prepare"),nextPart=$("backup-next-part"),partControls=$("backup-parts-controls");
let db=null,plan=null,blob=null,url=null,controller=null,busy=false,closed=false,index=0,results=[],historyWarning=false;
const folder=createFolderSaver(()=>db);
function release(){blob=null;if(url)URL.revokeObjectURL(url);url=null;save.hidden=native.hidden=alternate.hidden=true;native.removeAttribute("href");native.removeAttribute("download");}
function controls(state){busy=state;for(const e of [prepare,pick,save,alternate,all,choose,forget,partPrepare,nextPart])e.disabled=state||!db;cancel.hidden=!state||!controller;}
function showFolder(){const info=folder.info();$("backup-folder-options").hidden=!folder.supported;choose.hidden=!folder.supported;forget.hidden=!folder.supported||!info.name;choose.textContent=info.name?"Change Save Folder":"Choose Save Folder";folderLabel.textContent=!folder.supported?"Your browser uses its normal file-saving location. Check your device’s files after saving.":info.name?"Save folder: "+info.name+(info.permission==="granted"?".":". Permission may be requested when saving."):"No save folder selected. You will be asked when you save.";all.hidden=!folder.supported||!plan||plan.volumes.length<2;partControls.hidden=!plan||plan.volumes.length<2;}
function nextUnsaved(){if(!plan)return -1;for(let step=1;step<=plan.volumes.length;step++){const candidate=(index+step)%plan.volumes.length;if(candidate!==index&&!results[candidate])return candidate;}return -1;}
function showResults(){nextPart.hidden=nextUnsaved()<0||!results.some(Boolean);if(plan){for(let i=0;i<pick.options.length;i++){pick.options[i].textContent="Part "+(i+1)+" of "+plan.volumes.length+(results[i]==="verified"?" — Verified":results[i]==="requested"?" — Save requested":"");}}const verified=results.filter(x=>x==="verified").length,requested=results.filter(x=>x==="requested").length;$("backup-results").textContent=plan?verified+" of "+plan.volumes.length+" parts verified on your device"+(requested?"; "+requested+" requested — check your files.":".")+(historyWarning?" Backup status could not be stored in this browser.":""):"";}
async function updateHistory(result,part){
 if(!db||!plan)return;
 try{await db.recordBackupProgress({backupId:plan.id,fingerprint:plan.fingerprint,volumes:plan.volumes.length,recordingCount:plan.records.length,createdAt:plan.createdAt,result,part});}
 catch{historyWarning=true;showResults();}
 if(!closed)void refreshBackupStatus(db,$("backup-history-status"));
}
function showPrepared(result){
 blob=result;url=URL.createObjectURL(blob);native.href=url;native.download=backupFilename(plan,index);
 save.textContent=plan.volumes.length>1?"Save ZIP Part":"Save ZIP";save.hidden=!folder.supported;native.hidden=folder.supported;alternate.hidden=!canPickFile();all.hidden=!folder.supported||plan.volumes.length<2;
 status.textContent="ZIP part "+(index+1)+" of "+plan.volumes.length+" is ready. Save it to your device.";
}
async function build(){
 release();if(!plan||!db||closed)return;index=Number(pick.value);showResults();controller=new AbortController();controls(true);
 try{status.textContent="Preparing ZIP part "+(index+1)+"…";const result=await buildBackupVolume(db,plan,index,{signal:controller.signal,onProgress:title=>{status.textContent="Preparing "+title+"…";}});if(!closed)showPrepared(result);}
 catch(e){if(!closed)status.textContent=e.message||"Could not prepare ZIP. Your browser recordings are unchanged.";}
 finally{controller=null;controls(false);}
}
prepare.addEventListener("click",async()=>{
 if(busy||closed||!db)return;release();plan=null;results=[];historyWarning=false;partControls.hidden=all.hidden=true;showResults();controller=new AbortController();controls(true);status.textContent="Checking recordings and microphone tests…";
 try{plan=await planBackup(db,{signal:controller.signal,appearance:readAppearance(),onProgress:title=>{status.textContent="Checking "+title+"…";}});if(closed)return;pick.replaceChildren();plan.volumes.forEach((_,i)=>{const option=document.createElement("option");option.value=String(i);option.textContent="Part "+(i+1)+" of "+plan.volumes.length;pick.append(option);});index=0;partControls.hidden=plan.volumes.length===1;showResults();await updateHistory("prepared");}
 catch(e){if(!closed)status.textContent=e.message||"Could not prepare backup.";}
 finally{controller=null;controls(false);}
 if(plan&&!closed)await build();
});
pick.addEventListener("change",()=>{if(!busy)void build();});
partPrepare.addEventListener("click",()=>{if(!busy)void build();});
nextPart.addEventListener("click",()=>{if(busy)return;const next=nextUnsaved();if(next>=0){pick.value=String(next);void build();}});
cancel.addEventListener("click",()=>controller?.abort());
async function mark(result,part=index){
 if(results[part]!=="verified")results[part]=result;showResults();
 if(results.filter(x=>x==="verified").length===plan.volumes.length)status.textContent="All ZIP parts saved and verified. Keep a second copy somewhere safe.";
 else if(result==="verified")status.textContent="This ZIP part was saved and verified. Save every remaining part.";
 else status.textContent="Save requested. Check that this ZIP is on your device and opens correctly. Save every part.";
 await updateHistory(result,part);
}
save.addEventListener("click",async()=>{
 if(!blob||busy||closed)return;controls(true);
 try{const result=await folder.save(blob,backupFilename(plan,index));if(closed)return;if(result==="verified")await mark(result);else{status.textContent=result==="cancelled"?"Saving cancelled. Your browser recordings are unchanged.":"Folder access is needed. Try again or use another save option.";native.hidden=false;}}
 catch{if(!closed){status.textContent="Folder save could not be verified. Try another save option. Your browser recordings are unchanged.";native.hidden=false;}}
 finally{showFolder();controls(false);}
});
all.addEventListener("click",async()=>{
 if(!plan||busy||closed||!folder.supported)return;
 controller=new AbortController();controls(true);
 try{
  // Request folder access directly from this gesture before asynchronous builds.
  if(!await folder.ensureFolder()){status.textContent="Folder access is needed. Choose a save location.";return;}
  release();
  for(let i=0;i<plan.volumes.length;i++){
   if(results[i]==="verified")continue;
   if(controller.signal.aborted||closed)throw Error("Backup cancelled. Already saved ZIP parts are kept.");
   index=i;pick.value=String(i);status.textContent="Preparing ZIP part "+(i+1)+" of "+plan.volumes.length+"…";
   const part=await buildBackupVolume(db,plan,i,{signal:controller.signal});
   if(controller.signal.aborted||closed)throw Error("Backup cancelled. Already saved ZIP parts are kept.");
   const result=await folder.save(part,backupFilename(plan,i));
   if(result!=="verified")throw Error("Saving stopped. Already saved ZIP parts are kept.");
   await mark("verified",i);
  }
 }catch(e){if(!closed)status.textContent=e?.name==="AbortError"?"Saving cancelled.":(e.message||"Backup stopped. Already saved files are kept.");}
 finally{controller=null;showResults();showFolder();controls(false);}
});
alternate.addEventListener("click",async()=>{
 if(!blob||busy||closed)return;controls(true);
 try{const handle=await window.showSaveFilePicker({suggestedName:backupFilename(plan,index),types:[{description:"ZIP archive",accept:{"application/zip":[".zip"]}}]});await writeNewVerifiedFile(handle,blob);if(!closed)await mark("verified");}
 catch(e){if(!closed){status.textContent=e?.name==="AbortError"?"Saving cancelled.":(e.message||"File save could not be verified. Try again or use the alternative.");native.hidden=false;}}
 finally{controls(false);}
});
native.addEventListener("click",e=>{if(!blob||busy||closed){e.preventDefault();return;}if(results[index]!=="verified")void mark("requested");});
choose.addEventListener("click",async()=>{if(busy||!db)return;controls(true);try{await folder.choose();status.textContent="Save folder selected.";}catch(e){status.textContent=e?.name==="AbortError"?"Folder selection cancelled.":"Could not select a save folder.";}finally{showFolder();controls(false);}});
forget.addEventListener("click",async()=>{if(busy||!db)return;controls(true);try{await folder.forget();status.textContent="Save location forgotten. Your files remain on your device.";}catch{status.textContent="Could not forget the save location.";}finally{showFolder();controls(false);}});
async function load(){controls(true);try{db=await openRecordingStore({onVersionChange:()=>{controller?.abort();db=null;release();controls(true);status.textContent="Storage changed. Reload this page.";}});if(closed){db.close();return;}await folder.load();showFolder();status.textContent="Ready to prepare a backup.";void refreshBackupStatus(db,$("backup-history-status"));}catch{status.textContent="Cannot open local storage.";}finally{controls(false);}}
window.addEventListener("pagehide",()=>{closed=true;controller?.abort();release();db?.close();db=null;});
window.addEventListener("pageshow",e=>{if(e.persisted)window.location.reload();});
void load();


