import {openRecordingStore} from "./recording-storage.js?v=clean-wav-name-1";
import {createFolderSaver,canVerifySave,saveRecordingWav,confirmNativeWav} from "./device-save.js?v=clean-wav-name-1";
import {recoverySnapshot,recoverInterruptedAudio,recordingDuration} from "./recovery.js?v=recovery-3";
import {buildOriginalWav,planWavParts,deviceWavFilename,createWavPreview} from "./wav-export.js?v=clean-wav-name-1";
const $=id=>document.getElementById(id),status=$("recovery-status"),refresh=$("recovery-refresh"),recover=$("recover-recording"),list=$("recovered-list"),panel=$("recovery-player"),audio=$("recovery-audio"),download=$("recovery-download"),play=$("recovery-play"),parts=$("recovery-parts"),partSelect=$("recovery-part"),prepare=$("recovery-prepare");
const preview=createWavPreview(audio,download);
const folder=createFolderSaver(()=>db);
const nativeRequests=new Set();
let knownCopy=null,db=null,opening=null,busy=false,closed=false,epoch=0,job=null,selected=null,plan=[],preparedBlob=null,preparedName=null,preparedRange=null,nativeFallback=false;
async function store(){
 if(db)return db;
 if(!opening)opening=openRecordingStore({onVersionChange:()=>{db=null;opening=null;invalidate();status.textContent="Storage changed. Check again.";}}).then(async s=>{if(closed){s.close();throw Error("Page closed.");}db=s;await folder.load();return s;}).finally(()=>{opening=null;});
 return opening;
}
function clearPrepared(){preparedBlob=preparedName=preparedRange=null;nativeFallback=false;download.textContent="Save Original WAV";preview.clear();}
function invalidate(){epoch++;job?.abort();job=null;clearPrepared();panel.hidden=true;selected=null;plan=[];play.textContent="Play Recording";}
function controls(value){busy=value;refresh.setAttribute("aria-disabled",String(value));recover.setAttribute("aria-disabled",String(value));prepare.disabled=partSelect.disabled=value;}
function button(label,handler){const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",handler);return b;}
async function show(){
 const s=await store(),snapshot=await recoverySnapshot(s);
 if(closed)return;
 recover.hidden=Boolean(snapshot.lock?.live)||(!snapshot.lock&&!snapshot.orphaned.length);
 status.textContent=snapshot.lock?.live?"A recording may still be active in another tab. Check again after it stops. If interrupted, its lock normally expires within 30 seconds.":snapshot.lock?"An unfinished recording was found. Select Recover Saved Audio.":snapshot.recovered.length?"Recovered recordings are available below.":"No interrupted recordings found.";
 if(snapshot.orphaned.length)status.textContent+=" Additional unfinished recordings were found. Recover Saved Audio checks them without deleting audio.";
 list.replaceChildren();
 for(const m of snapshot.recovered){
  const item=document.createElement("article"),title=document.createElement("h3"),detail=document.createElement("p");
  title.textContent=m.title||"Recovered recording";detail.textContent=recordingDuration(m)+" · "+new Date(m.createdAt).toLocaleString()+" · Recovered";
  item.append(title,detail);
  if(m.frames>0)item.append(button("Listen or Save",()=>void select(m)));else{const p=document.createElement("p");p.textContent="No audio chunks were committed before interruption.";item.append(p);}
  list.append(item);
 }
}
async function action(fn){
 if(busy||closed)return;controls(true);
 try{await fn();}catch(e){if(!closed)status.textContent=e.message||"Recovery could not finish. Saved audio was not deleted.";}finally{controls(false);}
}
async function select(m){
 await action(async()=>{
  invalidate();const generation=epoch;const controller=new AbortController();job=controller;status.textContent="Checking saved audio…";
  const s=await store();const p=await planWavParts(s,m.id,{signal:controller.signal});if(generation!==epoch||closed)return;
  selected=m;plan=p;partSelect.replaceChildren();
  for(let i=0;i<p.length;i++){const o=document.createElement("option");o.value=String(i);o.textContent="Part "+(i+1)+" of "+p.length;partSelect.append(o);}
  parts.hidden=p.length===1;panel.hidden=false;await build(0,generation,controller.signal);
 });
}
async function build(index,generation,signal){
 clearPrepared();play.disabled=true;
 const m=selected,p=plan[index];if(!m||!p)return;
 status.textContent="Preparing original WAV…";
 const result=await buildOriginalWav(await store(),m.id,{...p,signal});
 if(generation!==epoch||closed)return;
 const copies=await db.getRecordingStatuses([m.id]);if(generation!==epoch||closed)return;knownCopy=copies[m.id];preparedBlob=result.blob;preparedRange={id:m.id,startChunk:result.startChunk,endChunk:result.endChunk};preparedName=deviceWavFilename(m.title,plan.length>1?index+1:undefined);preview.load(preparedBlob,preparedName);play.disabled=false;
 status.textContent="Recovered audio ready. Save a copy and verify it opens on your device.";
}
refresh.addEventListener("click",()=>void action(show));
recover.addEventListener("click",()=>void action(async()=>{invalidate();const result=await recoverInterruptedAudio(await store());await show();status.textContent=result.invalid.length?"Some audio could not be validated. No audio was deleted.":result.recovered.length?"Interrupted recordings recovered. Listen or save below.":"No unfinished recordings found.";}));
prepare.addEventListener("click",()=>void action(async()=>{job?.abort();job=new AbortController();await build(Number(partSelect.value),++epoch,job.signal);}));
partSelect.addEventListener("change",()=>{clearPrepared();play.disabled=true;});
play.addEventListener("click",async()=>{if(!audio.paused){audio.pause();audio.currentTime=0;return;}try{await audio.play();}catch{status.textContent="Playback failed. You can still save the original WAV."; }});
audio.addEventListener("playing",()=>{play.textContent="Stop Playback";});audio.addEventListener("pause",()=>{play.textContent="Play Recording";});audio.addEventListener("ended",()=>{play.textContent="Play Recording";});
download.addEventListener("click",event=>{
 if(busy||closed||!preparedBlob){event.preventDefault();return;}
 if(!canVerifySave(folder)||nativeFallback){if(!confirmNativeWav(knownCopy,preparedRange,nativeRequests)){event.preventDefault();status.textContent="Saving cancelled.";return;}status.textContent="Save requested. Open the saved WAV to verify it.";return;}
 event.preventDefault();
 void action(async()=>{
  try{const outcome=await saveRecordingWav({folder,blob:preparedBlob,filename:preparedName,store:db,range:preparedRange,copy:knownCopy});if(outcome.copy)knownCopy=outcome.copy;status.textContent=outcome.result==="verified"?outcome.statusWarning?"WAV saved and verified, but My Recordings could not be updated.":outcome.duplicate?"Extra WAV saved and added to My Recordings.":"WAV saved and verified on your device.":outcome.result==="cancelled"?"Saving cancelled.":outcome.result==="existing"?"That file already exists. Choose a different name on your next Save.":"Folder access is needed. Select Save Original WAV again.";}
  catch{status.textContent="File save could not be verified. Select Save WAV to Device to use the browser’s normal save option.";nativeFallback=true;download.textContent="Save WAV to Device";}
 });
});
window.addEventListener("pagehide",()=>{closed=true;invalidate();db?.close();db=null;});
window.addEventListener("pageshow",event=>{if(event.persisted){closed=false;void action(show);}});
void action(show);


