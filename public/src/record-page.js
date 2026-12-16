import {createPCMRecorder} from "./pcm-recorder.js";
import {openRecordingStore,storageEstimate,requestStoragePersistence} from "./recording-storage.js";
import {recordingDuration} from "./recovery.js";
import {buildOriginalWav,planWavParts,createWavPreview,wavFilename} from "./wav-export.js";
const $=id=>document.getElementById(id),status=$("record-status"),saved=$("record-saved"),title=$("record-name"),start=$("record-start"),pause=$("record-pause"),stop=$("record-stop"),cancel=$("record-cancel"),panel=$("record-review"),player=$("record-audio"),download=$("record-download"),play=$("record-play"),select=$("record-part"),prepare=$("record-prepare");
const preview=createWavPreview(player,download),segments=[...$("record-meter").children];
let recorder=null,db=null,closed=false,busy=false,ready=false,selected=null,parts=[],generation=0,exportJob=null;
const enabled=(el,on)=>el.setAttribute("aria-disabled",String(!on));
const available=el=>el.getAttribute("aria-disabled")!=="true";
function state(s,detail=""){
 const active=["starting","recording","paused","pausing","resuming","stopping"].includes(s);
 enabled(start,ready&&!active&&!busy);pause.textContent=["paused","resuming"].includes(s)?"Resume":"Pause";enabled(pause,["recording","paused"].includes(s)&&!busy);enabled(stop,["recording","paused"].includes(s));enabled(cancel,s==="starting");
 title.readOnly=active;
 $("record-state").textContent=({starting:"Preparing microphone",recording:"Recording",paused:"Paused",pausing:"Pausing",resuming:"Resuming",stopping:"Saving",completed:"Saved",interrupted:"Interrupted",failed:"Not recording",idle:"Ready"})[s]||s;
 $("record-state").dataset.state=s;
 if(detail)status.textContent=detail;
 if(s!=="recording")meter(0);
 if(s==="interrupted"){ready=false;enabled(start,false);$("record-recovery").hidden=false;status.textContent=(detail||"Recording interrupted.")+" Saved audio may be recovered from Recover Recordings.";}
}
function meter(peak){
 const dbfs=peak>0?Math.max(-60,20*Math.log10(peak)):-60;
 segments.forEach((el,i)=>{const low=-60+i*2.5,high=low+2.5;el.dataset.zone=high<=-24?"yellow":low>=-6?"red":"green";el.classList.toggle("lit",dbfs>low);});
 $("record-level-text").textContent=peak===0?"No signal":dbfs> -6?"Too loud":dbfs< -24?"Too quiet":"In range";
}
function clearSaveConfirmation(){const notice=$("record-save-confirmation");notice.hidden=true;notice.textContent="";}
function showSaveConfirmation(m){const notice=$("record-save-confirmation");notice.hidden=false;notice.textContent="✓ Recording saved successfully — "+m.title+" ("+recordingDuration(m)+"). Available in My Recordings.";}
function clearReview(){generation++;exportJob?.abort();exportJob=null;preview.clear();panel.hidden=true;selected=null;parts=[];play.textContent="Play Recording";}
async function checkStorage(){
 if(closed)return;ready=false;enabled(start,false);
 try{
  if(!db)db=await openRecordingStore({onVersionChange:()=>{ready=false;recorder?.dispose();db=null;enabled(start,false);status.textContent="Storage changed. Reload this page.";}});
  if(closed){db.close();db=null;return;}
  await db.probe();const lock=await db.captureState();const estimate=await storageEstimate();
  if(closed)return;
  $("record-recovery").hidden=!lock;
  if(lock){status.textContent=lock.live?"Another recording may still be active. Check recovery before recording.":"An interrupted recording needs recovery before starting.";return;}
  if(estimate.available!==null&&estimate.available<1024*1024){status.textContent="Not enough available local storage. Free space before recording.";return;}
  ready=true;status.textContent="Ready to record. Audio is saved automatically on this device.";
 }catch(e){status.textContent=e?.message||"Local storage unavailable. Recording is disabled.";}
 finally{if(!closed)enabled(start,ready&&!busy);}
}
function defaultTitle(){return "Recording "+new Date().toLocaleString();}
start.addEventListener("click",async()=>{
 if(!available(start)||busy||closed)return;
 clearSaveConfirmation();clearReview();busy=true;ready=false;enabled(start,false);saved.textContent="00:00";meter(0);
 const current=createPCMRecorder({store:db,onState:({state:s,detail})=>{if(!closed&&recorder===current)state(s,detail);},onProgress:p=>{
  if(closed||recorder!==current)return;saved.textContent=recordingDuration(p.manifest);meter(p.peak);
  $("record-quality").textContent=p.clipped?"Clipping detected in the latest saved audio.":"Original audio saved locally.";
 }});
 recorder=current;
 try{await current.start({title:title.value.trim()||defaultTitle()});if(!closed)status.textContent="Recording. Speak naturally and pause whenever you need a rest.";}
 catch(e){if(!closed){status.textContent=e?.message||"Recording could not start.";if(current.state==="interrupted")status.textContent+=" Use Recover Recordings.";else await checkStorage();}}
 finally{busy=false;if(!closed)state(current.state);}
});
async function transition(method,el){
 if(!available(el)||busy||closed||!recorder)return;
 busy=true;try{await recorder[method]();if(!closed)status.textContent=method==="pause"?"Paused. Resume whenever you are ready.":"Recording resumed.";}
 catch(e){if(!closed)status.textContent=e.message+" Saved audio is retained.";}
 finally{busy=false;if(!closed)state(recorder.state);}
}
pause.addEventListener("click",()=>{if(recorder?.state==="recording")void transition("pause",pause);else if(recorder?.state==="paused")void transition("resume",pause);});
cancel.addEventListener("click",()=>{if(available(cancel)){recorder?.dispose();status.textContent="Setup cancelled. Check recovery if an unfinished session was created.";}});
stop.addEventListener("click",async()=>{
 if(!available(stop)||busy||closed)return;busy=true;status.textContent="Saving recording…";
 let finalized=null;
 try{const m=await recorder.stop();if(closed)return;finalized=m;saved.textContent=recordingDuration(m);if(m.frames){showSaveConfirmation(m);status.textContent="Preparing WAV for playback and download…";}await review(m);}
 catch(e){if(!closed)status.textContent=finalized?"Recording saved in My Recordings, but WAV preparation failed. "+e.message:e.message+" Check Recover Recordings for committed audio.";}
 finally{busy=false;if(!closed){const message=status.textContent;await checkStorage();state(recorder.state);if(ready&&finalized)status.textContent=finalized.frames?(message==="Preparing WAV for playback and download…"?"Ready for another recording.":message):"No audio was captured. Start a new recording when ready.";}}
});
async function review(m){
 clearReview();if(!m.frames){status.textContent="No audio was captured. Start a new recording when ready.";return;}
 const g=generation,job=new AbortController();exportJob=job;
 const p=await planWavParts(db,m.id,{signal:job.signal});if(closed||g!==generation)return;
 selected=m;parts=p;select.replaceChildren();
 for(let i=0;i<p.length;i++){const o=document.createElement("option");o.value=String(i);o.textContent="Part "+(i+1)+" of "+p.length;select.append(o);}
 $("record-parts").hidden=p.length===1;panel.hidden=false;await build(0,g,job.signal);
}
async function build(index,g,signal){
 preview.clear();play.disabled=true;const m=selected,p=parts[index];if(!m||!p)return;
 $("record-review-status").textContent="Preparing original WAV…";
 const w=await buildOriginalWav(db,m.id,{...p,signal});if(closed||g!==generation)return;
 preview.load(w.blob,wavFilename(m.title,m.id,parts.length>1?index+1:undefined));play.disabled=false;
 $("record-review-status").textContent="Original WAV ready. Download a copy and verify it opens.";
}
select.addEventListener("change",()=>{generation++;exportJob?.abort();preview.clear();play.disabled=true;});
prepare.addEventListener("click",async()=>{if(!selected||closed)return;exportJob?.abort();exportJob=new AbortController();try{await build(Number(select.value),++generation,exportJob.signal);}catch(e){$("record-review-status").textContent=e.message;}});
play.addEventListener("click",async()=>{if(play.disabled)return;if(!player.paused){player.pause();player.currentTime=0;return;}try{await player.play();}catch{$("record-review-status").textContent="Playback failed. Download the WAV to listen."; }});
player.addEventListener("playing",()=>{play.textContent="Stop Playback";});player.addEventListener("pause",()=>{play.textContent="Play Recording";});player.addEventListener("ended",()=>{play.textContent="Play Recording";});
download.addEventListener("click",()=>{$("record-review-status").textContent="Download requested. Verify the saved file before relying on it as a backup.";});
$("record-persist").addEventListener("click",async()=>{const result=await requestStoragePersistence();$("record-storage-status").textContent=result==="granted"?"Persistent storage granted. Still keep downloaded backups.":"Persistent storage not granted or unavailable. Keep downloaded backups.";});
window.addEventListener("pagehide",()=>{closed=true;recorder?.dispose();clearReview();db?.close();db=null;});
window.addEventListener("pageshow",e=>{if(e.persisted){clearSaveConfirmation();closed=false;busy=false;recorder=null;state("idle");void checkStorage();}});
state("idle");void checkStorage();
