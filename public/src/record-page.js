import {startAcapelaSync} from "./acapela-auto.js?v=save-all-1";
import {createTranscriptionQueue,transcriptionProgress} from "./whisper-queue.js?v=2";
import {deviceRecordingTitle,defaultRecordingTitle} from "./wav-export.js?v=clean-wav-name-1";
import {drawDbMeter,meterPeakDb} from "./db-meter.js?v=1";
import {recordingReadiness} from "./record-readiness.js?v=storage-validation-1";
import {createPCMRecorder} from "./pcm-recorder.js?v=whisper-1";
import {openRecordingStore,storageEstimate,requestStoragePersistence} from "./recording-storage.js?v=save-all-1";
import {recordingDuration,recoverySnapshot,recoverInterruptedAudio} from "./recovery.js?v=recovery-3";
import {createLastPlayback} from "./last-playback.js?v=2";
import {playbackTime} from "./playback-meter.js?v=2";
const $=id=>document.getElementById(id),status=$("record-status"),saved=$("record-saved"),title=$("record-name"),start=$("record-start"),pause=$("record-pause"),stop=$("record-stop"),library=$("record-library"),backupNav=$("record-backup-nav");
import {createDeviceSavePanel} from "./device-save.js?v=voice-filters-1";
import {storageRisk,storageRiskMessage} from "./storage-protection.js?v=1";
const segments=[...$("record-meter").children];
drawDbMeter(segments,-90);
const playback=createLastPlayback({audio:$("record-last-audio"),button:$("record-playback"),onError:message=>{if(!closed)status.textContent=message;},onState:showPlaybackState,onProgress:({seconds,peak})=>{if(!closed){saved.textContent=playbackTime(seconds);meter(peak);}}});
let recorder=null,db=null,closed=false,busy=false,ready=false,previousDisplay=null,calibratedDevice=null;
const acapela=startAcapelaSync({getStore:()=>db,status:$("acapela-status"),canRun:()=>!closed&&!busy&&ready});
const queue=createTranscriptionQueue({getStore:()=>db,canRun:()=>!closed&&!busy&&ready&&document.visibilityState!=="hidden",onRecord:()=>void acapela.run(),onProgress:(_id,p)=>{if(!closed&&!busy)$("record-transcription-status").textContent=transcriptionProgress(p);}});
const deviceSave=createDeviceSavePanel({panel:$("device-save-panel"),link:$("device-save-link"),select:$("device-save-part"),status:$("device-save-status"),getStore:()=>db});
function showPlaybackState(playing){
 if(closed)return;
 const indicator=$("record-state"),label=$("record-duration-label");
 if(playing){
  previousDisplay={state:indicator.textContent,mode:indicator.dataset.state,time:saved.textContent,message:status.textContent};
  indicator.textContent="Playback";indicator.dataset.state="playback";saved.textContent="00:00";saved.setAttribute("aria-label","Elapsed playback time");label.textContent="Playback time";status.textContent="Playing last saved recording.";meter(0);enabled(start,false);
 }else if(previousDisplay){
  const old=previousDisplay;previousDisplay=null;indicator.textContent=old.state;indicator.dataset.state=old.mode;saved.textContent=old.time;saved.setAttribute("aria-label","Saved recording duration");label.textContent="Saved recording duration";status.textContent=old.message;meter(0);enabled(start,ready&&!busy);
 }
}
const enabled=(el,on)=>el.setAttribute("aria-disabled",String(!on));
const available=el=>el.getAttribute("aria-disabled")!=="true";
function state(s,detail=""){
 const active=["starting","recording","paused","pausing","resuming","stopping"].includes(s);
 enabled(start,ready&&!active&&!busy);pause.textContent=["paused","resuming"].includes(s)?"Resume":"Pause";enabled(pause,["recording","paused"].includes(s)&&!busy);enabled(stop,["recording","paused"].includes(s));enabled(library,!active&&!busy);enabled(backupNav,!active&&!busy);playback.setAllowed(!active&&!busy&&!closed);
 title.readOnly=active;if(active)$("record-backup-reminder").hidden=true;
 $("record-state").textContent=({starting:"Preparing microphone",recording:"Recording",paused:"Paused",pausing:"Pausing",resuming:"Resuming",stopping:"Saving",completed:"Saved",interrupted:"Interrupted",failed:"Not recording",idle:"Ready"})[s]||s;
 $("record-state").dataset.state=s;
 if(detail)status.textContent=detail;
 if(s!=="recording")meter(0);
 if(s==="interrupted"){ready=false;enabled(start,false);$("record-recovery").hidden=false;status.textContent=(detail||"Recording interrupted.")+" Saved audio may be recovered from Recover Recordings.";}
}
function meter(peak){
 const dbfs=meterPeakDb(peak);
 drawDbMeter(segments,dbfs);
 $("record-level-text").textContent=peak===0?"No signal":dbfs> -6?"Too loud":dbfs< -24?"Too quiet":"In range";
}
function clearSaveOptions(){$("record-backup-reminder").hidden=true;deviceSave.clear();}
function requireGettingStarted(){ready=false;enabled(start,false);playback.clear();status.textContent="Complete Getting Started and save both microphone tests before recording.";$("record-setup-required").hidden=false;window.location.replace("help.html?ambient=required");}
async function checkStorage(){
 if(closed)return;ready=false;enabled(start,false);playback.clear();
 try{
  if(!db)db=await openRecordingStore({onVersionChange:()=>{void queue.stop();ready=false;recorder?.dispose();db=null;enabled(start,false);status.textContent="Storage changed. Reload this page.";}});
  if(closed){db.close();db=null;return;}
  await db.probe();let recoveredCount=0;const snapshot=await recoverySnapshot(db);if(closed)return;
  if(!snapshot.lock?.live&&(snapshot.lock||snapshot.orphaned.length)){const result=await recoverInterruptedAudio(db);if(closed)return;if(result.invalid.length){$("record-recovery").hidden=false;status.textContent="Some interrupted audio needs recovery attention. No audio was deleted.";return;}recoveredCount=result.recovered.length;}
  const setup=await recordingReadiness(db);if(closed)return;if(!setup.ready){requireGettingStarted();return;}calibratedDevice=setup.deviceId;$("record-setup-required").hidden=true;const lock=await db.captureState();const estimate=await storageEstimate();
  if(closed)return;
  $("record-recovery").hidden=!lock;
  if(lock){status.textContent=lock.live?"Another recording may still be active. Check recovery before recording.":"An interrupted recording needs recovery before starting.";return;}
  if(storageRisk(estimate.available)==="critical"){status.textContent="Not enough available local storage. Free space before recording.";return;}
  ready=true;status.textContent=recoveredCount?"Interrupted recordings recovered. Review and save copies in My Recordings.":"Ready to record. Audio is saved automatically in this browser.";
  $("record-storage-warning").textContent=storageRiskMessage(storageRisk(estimate.available));
  void playback.prepare(db);
 }catch(e){status.textContent=e?.message||"Local storage unavailable. Recording is disabled.";}
 finally{if(!closed)enabled(start,ready&&!busy);}
}

start.addEventListener("click",async()=>{
 if(!available(start)||busy||closed||deviceSave.isSaving())return;
 clearSaveOptions();$("record-storage-warning").textContent="";busy=true;playback.clear();ready=false;enabled(start,false);saved.textContent="00:00";meter(0);
 const current=createPCMRecorder({store:db,requireAmbient:true,onStorageRisk:risk=>{if(!closed&&recorder===current)$("record-storage-warning").textContent=storageRiskMessage(risk);},onState:({state:s,detail})=>{if(!closed&&recorder===current)state(s,detail);},onLevel:peak=>{if(!closed&&recorder===current&&current.state==="recording")meter(peak);},onProgress:p=>{
  if(closed||recorder!==current)return;saved.textContent=recordingDuration(p.manifest);
  $("record-quality").textContent=p.clipped?"Clipping detected in the latest saved audio.":"Original audio saved locally.";
 }});
 recorder=current;
 try{acapela.stop();const beforeCapture=queue.pauseForCapture();void beforeCapture.catch(()=>{});$("record-transcription-status").textContent="";await current.start({beforeCapture,title:deviceRecordingTitle(title.value.trim()||defaultRecordingTitle()),deviceId:calibratedDevice});if(!closed)status.textContent="Recording. Speak naturally and pause whenever you need a rest.";}
 catch(e){if(!closed){if(e?.code==="ambient-required"||e?.name==="NotAllowedError"||e?.name==="NotFoundError"||e?.name==="OverconstrainedError"){requireGettingStarted();return;}status.textContent=e?.message||"Recording could not start.";if(current.state==="interrupted")status.textContent+=" Use Recover Recordings.";else await checkStorage();}}
 finally{busy=false;if(!closed){state(current.state);if(!["recording","paused","starting"].includes(current.state))void queue.resume();}}
});
async function transition(method,el){
 if(!available(el)||busy||closed||!recorder)return;
 busy=true;try{await recorder[method]();if(!closed)status.textContent=method==="pause"?"Paused. Resume whenever you are ready.":"Recording resumed.";}
 catch(e){if(!closed)status.textContent=e.message+" Saved audio is retained.";}
 finally{busy=false;if(!closed)state(recorder.state);}
}
pause.addEventListener("click",()=>{if(recorder?.state==="recording")void transition("pause",pause);else if(recorder?.state==="paused")void transition("resume",pause);});
library.addEventListener("click",event=>{if(!available(library)||busy)event.preventDefault();});
backupNav.addEventListener("click",event=>{if(!available(backupNav)||busy){event.preventDefault();status.textContent="Finish saving your recording before opening Backup.";}});
stop.addEventListener("click",async()=>{
 if(!available(stop)||busy||closed)return;busy=true;status.textContent="Saving recording…";
 let finalized=null;
 try{const m=await recorder.stop();if(closed)return;finalized=m;saved.textContent=recordingDuration(m);if(m.frames){$("record-backup-reminder").hidden=false;deviceSave.show(m);}status.textContent=m.frames?"Ready for another recording.":"No audio was captured. Start a new recording when ready.";}
 catch(e){if(!closed)status.textContent=e.message+" Check Recover Recordings for committed audio.";}
 finally{if(!closed){const message=status.textContent;await checkStorage();busy=false;state(recorder.state);if(ready)status.textContent=message;void queue.resume();}else busy=false;}
});
$("record-persist").addEventListener("click",async()=>{const result=await requestStoragePersistence();$("record-storage-status").textContent=result==="granted"?"Persistent storage granted. Still keep backup copies saved to your device.":"Persistent storage not granted or unavailable. Keep backup copies saved to your device.";});
window.addEventListener("pagehide",()=>{closed=true;deviceSave.clear();playback.clear();recorder?.dispose();const connection=db;db=null;void queue.stop().finally(()=>connection?.close());});
window.addEventListener("pageshow",e=>{if(e.persisted){previousDisplay=null;saved.textContent="00:00";saved.setAttribute("aria-label","Saved recording duration");$("record-duration-label").textContent="Saved recording duration";clearSaveOptions();closed=false;busy=false;recorder=null;state("idle");void checkStorage().then(()=>queue.resume());}});
state("idle");void checkStorage().then(()=>queue.resume());



// Protect every masthead link while recording or saving, not just Backup.
const headerLinks=[...document.querySelectorAll(".site-header a")].filter(a=>a!==backupNav);
function syncHeaderNavigation(){for(const a of headerLinks)a.setAttribute("aria-disabled",String(!available(backupNav)));}
new MutationObserver(syncHeaderNavigation).observe(backupNav,{attributes:true,attributeFilter:["aria-disabled"]});
syncHeaderNavigation();
for(const a of headerLinks)a.addEventListener("click",event=>{if(!available(backupNav)||busy){event.preventDefault();status.textContent="Finish saving your recording before leaving the studio.";}});

setInterval(()=>{if(!closed&&!busy&&ready)void queue.run();},5000);
document.addEventListener("visibilitychange",()=>{if(document.hidden)void queue.stop();else if(!busy&&ready)void queue.run();});
