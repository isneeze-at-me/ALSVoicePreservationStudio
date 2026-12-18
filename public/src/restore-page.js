import {openRecordingStore} from "./recording-storage.js?v=restore-1";
import {inspectBackup,restoreBackup} from "./restore.js?v=storage-validation-1";
const $=id=>document.getElementById(id),input=$("restore-files"),check=$("restore-check"),save=$("restore-confirm"),cancel=$("restore-cancel"),status=$("restore-status"),clear=$("restore-clear"),done=$("restore-done"),fileCount=$("restore-file-count");
let db=null,plan=null,busy=false,controller=null,closed=false,files=[];
function controls(){input.disabled=busy||!db;check.disabled=busy||!db||!files.length;clear.disabled=busy;clear.hidden=!files.length;save.disabled=busy||!db||!plan;cancel.hidden=!busy;$("restore-appearance").disabled=busy;}
function reset(){plan=null;save.hidden=true;$("restore-summary").textContent="";$("restore-appearance-label").hidden=true;controls();}
function describeFiles(){fileCount.textContent=files.length?files.length+" ZIP "+(files.length===1?"file":"files")+" selected: "+files.slice(0,4).map(f=>f.name).join(", ")+(files.length>4?" and "+(files.length-4)+" more.":"."):"No files selected.";}
input.addEventListener("change",()=>{if(busy)return;done.hidden=true;for(const file of input.files){if(!files.some(f=>f.name===file.name&&f.size===file.size&&f.lastModified===file.lastModified))files.push(file);}input.value="";describeFiles();reset();status.textContent="Select Check Backup when all parts are selected.";});
clear.addEventListener("click",()=>{if(busy)return;files=[];input.value="";done.hidden=true;describeFiles();reset();status.textContent="Selection cleared. Your ZIP files are unchanged.";});
check.addEventListener("click",async()=>{
 if(busy||!db||closed)return;reset();if(!files.length){status.textContent="Choose all ZIP files from one backup.";return;}
 busy=true;controller=new AbortController();controls();status.textContent="Checking backup files…";
 try{const checked=await inspectBackup([...files],{signal:controller.signal,onProgress:name=>{status.textContent="Checking "+name+"…";}});if(closed)return;
  if((await db.captureState())?.live)throw Error("Finish the active recording first.");
  const existing=new Set((await db.list()).map(m=>m.id));plan=checked;const duplicates=plan.records.filter(r=>existing.has(r.m.id)).length;
  $("restore-summary").textContent=plan.records.length+" recordings in this backup. "+duplicates+" already on this device and will be skipped. "+(plan.calibration.ambient||plan.calibration.voice?"Microphone test data will be retained as historical data. ":"");
  save.hidden=false;$("restore-appearance-label").hidden=false;status.textContent="Backup integrity checks passed. Select Restore Recordings to import.";
 }catch(e){if(!closed)status.textContent=e.message||"Could not verify backup. No recordings were changed.";}
 finally{busy=false;controller=null;controls();}
});
save.addEventListener("click",async()=>{
 if(!plan||busy||closed||!db)return;busy=true;controller=new AbortController();controls();
 const applyAppearance=$("restore-appearance").checked;
 try{const result=await restoreBackup(db,plan,{signal:controller.signal,onProgress:title=>{status.textContent="Restoring "+title+"…";}});if(closed)return;
  let appearanceMessage="";if(applyAppearance){try{localStorage.setItem("alsvoice-appearance-v1",JSON.stringify(plan.appearance));document.documentElement.dataset.size=plan.appearance.size;document.documentElement.dataset.contrast=plan.appearance.contrast;}catch{appearanceMessage=" Appearance settings could not be saved.";}}
  status.textContent=result.imported+" recordings restored. "+result.skipped.length+" existing recordings kept unchanged. Repeat the microphone tests before recording."+appearanceMessage;input.value="";files=[];describeFiles();reset();done.hidden=false;
 }catch(e){if(!closed)status.textContent=(e.message||"Restore could not finish.")+" Existing recordings and your ZIP files are unchanged.";}
 finally{busy=false;controller=null;controls();}
});
cancel.addEventListener("click",()=>controller?.abort());
async function load(){controls();try{db=await openRecordingStore({onVersionChange:()=>{controller?.abort();db=null;reset();status.textContent="Storage changed. Reload this page.";}});if(closed){db.close();return;}status.textContent="Select the ZIP backup files from your device.";}catch{status.textContent="Cannot open local storage.";}finally{controls();}}
window.addEventListener("pagehide",()=>{closed=true;controller?.abort();db?.close();db=null;});
window.addEventListener("pageshow",e=>{if(e.persisted)window.location.reload();});
void load();


