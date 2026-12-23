import {libraryPlaybackPlan,loadLibraryPlaybackPart} from "./library-playback.js?v=1";
import {createFilenameEditor,canBrowseSavedLocation,browseSavedLocation} from "./recording-card-controls.js?v=1";
import {finishRecordingSave} from "./save-all.js?v=voice-filters-1";
import {isSaveCurrent} from "./recording-status.js?v=save-all-1";
import {createCategoryField} from "./category-field.js?v=3";
import {startAcapelaSync} from "./acapela-auto.js?v=save-all-1";
import {createTranscriptionQueue,transcriptionProgress} from "./whisper-queue.js?v=2";
import {createTranscriptionField} from "./transcription-field.js?v=whisper-blink-1";
import {renderStatusRow,recordingStatus} from "./recording-status.js?v=auto-mp3-1";
import {drawDbMeter,meterPeakDb,METER_SEGMENTS} from "./db-meter.js?v=1";
import {openRecordingStore,needsTranscription} from "./recording-storage.js?v=save-all-1";
import {refreshBackupStatus} from "./backup-history.js";
import {recordingDuration} from "./recovery.js";
import {planWavParts,buildOriginalWav,deviceWavFilename,WAV_MAX_DATA} from "./wav-export.js?v=clean-wav-name-1";
import {playbackPeak,playbackTime} from "./playback-meter.js?v=2";
import {canVerifySave,saveRecordingWav,confirmNativeWav,createFolderSaver} from "./device-save.js?v=voice-filters-1";
import {deleteProcessedDevice} from "./processed-device.js?v=save-all-1";
import {deleteDeviceWavs,hasDeviceCopy} from "./device-delete.js?v=audio-folders-1";
import {savedRecordings,libraryTotals,sortedRecordings,formatBytes} from "./library-model.js?v=auto-mp3-1";
const $=id=>document.getElementById(id),status=$("library-status"),list=$("library-list"),audio=$("library-audio");
let db=null,closed=false,items=[],busy=false,deletePanel=null,deleteButton=null,loadVersion=0;
let active=null,playJob=null,playVersion=0,playUrl=null,timer=null,playing=false,started=false,envelope=null,partPlan=[],partIndex=0,offset=0,playbackDuration=0,playbackKind="original";
const folderSaver=createFolderSaver(()=>db);
const nativeRequests=new Set();
const acapela=startAcapelaSync({getStore:()=>db,status:$("acapela-status"),canRun:()=>!closed&&!busy});
const transcriptionDrafts=new Map();
const categoryDrafts=new Map();
const transcriptionProgressById=new Map();
const fieldFor=id=>list.querySelector('[data-transcription-for="'+id+'"]');
const queue=createTranscriptionQueue({getStore:()=>db,canRun:()=>!closed&&document.visibilityState!=="hidden",onProgress:(id,p)=>{if(closed)return;const active=["loading","download","ready","transcribing"].includes(p.stage);if(active)transcriptionProgressById.set(id,p);else transcriptionProgressById.delete(id);fieldFor(id)?.setProgress(active?transcriptionProgress(p):"",active?p.stage:"");},onRecord:m=>{if(closed)return;const item=items.find(r=>r.id===m.id);if(item){Object.assign(item,{transcription:m.transcription,transcriptionState:m.transcriptionState,updatedAt:m.updatedAt});updateSave(list.querySelector('[data-save-for="'+m.id+'"]'),item);}fieldFor(m.id)?.updateTranscription(m);void acapela.run();void refreshBackupStatus(db,$("library-backup-status"));}});
async function saveReady(event){
 if(busy||closed||!preparedWav){event.preventDefault();return;}
 const part=preparedRange,item=items.find(m=>m.id===part.id);
 if(!canVerifySave(folderSaver)||nativeFallback){
  status.textContent="Save requested. A verified WAV is required before editing.";
  if(!confirmNativeWav(item?.deviceCopy,part,nativeRequests)){event.preventDefault();status.textContent="Saving cancelled. The browser copy is unchanged.";}
  fallbackRecordingId=null;return;
 }
 event.preventDefault();busy=true;const v=downloadVersion;setSaveProgress(downloadLink,true);
 function fallback(){if(v!==downloadVersion||closed)return;nativeFallback=true;fallbackRecordingId=part.id;status.textContent="File save could not be verified. Select Save again to use your browser’s normal save option.";}
 try{
  const outcome=await saveRecordingWav({folder:folderSaver,blob:preparedWav,filename:preparedName,store:db,range:part,copy:item?.deviceCopy});
  if(closed||v!==downloadVersion)return;
  if(outcome.result==="verified"){
   if(outcome.statusWarning){status.textContent="WAV saved and verified, but My Recordings could not be updated.";return;}
   let state="permission";
   try{if(folderSaver.supported)state=await finishRecordingSave(db,part.id,message=>{if(!closed)status.textContent=message;});}
   catch(e){closePanels();await refresh();if(!closed)status.textContent=e.message||"Original WAV saved, but the other formats could not be saved. Try Save again.";return;}
   if(closed)return;
   if(state==="parts"){if(item){item.deviceCopy=(await db.getRecordingStatuses([part.id]))[part.id];}status.textContent="Save every remaining WAV part.";return;}
   closePanels();await refresh();
   status.textContent=state==="saved"?"WAV, MP3 and ZIP packages saved.":state==="waiting"?"WAV and MP3 saved. ZIP packages update when transcription finishes.":state==="parts"?"Save every remaining WAV part.":"WAV saved. Use folder access to save the other formats.";
  }else if(outcome.result==="cancelled")status.textContent="Saving cancelled. The browser copy is unchanged.";
  else if(outcome.result==="existing")status.textContent="That file already exists. Open Save again and choose a different name.";
  else if(outcome.result==="permission-required")status.textContent="Folder access is needed. Open Save again to choose a location.";
  else fallback();
 }catch{fallback();}finally{if(!closed&&v===downloadVersion)clearDownload();busy=false;}
}
let preparedWav=null,preparedName=null,preparedRange=null,nativeFallback=false,fallbackRecordingId=null;
let downloadJob=null,downloadVersion=0,downloadUrl=null,downloadLink=null,activePartBox=null;
const button=(label,action)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",action);return b;};
function meterLevel(card,peak){
 drawDbMeter(card.meter,meterPeakDb(peak));
}
function tick(){if(active&&playing){active.time.textContent=playbackTime(offset+audio.currentTime)+" / "+playbackTime(playbackDuration);meterLevel(active,playbackPeak(envelope,audio.currentTime));}}
function releaseAudio(){clearInterval(timer);timer=null;started=false;audio.pause();audio.removeAttribute("src");audio.load();if(playUrl)URL.revokeObjectURL(playUrl);playUrl=null;envelope=null;}
function stopPlayback(){playVersion++;playJob?.abort();playJob=null;playing=false;releaseAudio();if(active){active.play.textContent="Playback";active.row.hidden=true;meterLevel(active,0);}active=null;partPlan=[];partIndex=0;offset=0;playbackDuration=0;playbackKind="original";}
function clearDownload(){nativeFallback=false;preparedWav=preparedName=preparedRange=null;downloadVersion++;downloadJob?.abort();downloadJob=null;if(downloadLink){setSaveProgress(downloadLink,false);downloadLink.removeAttribute("download");downloadLink.setAttribute("href","#");}if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=null;downloadLink=null;}
function closeDownloadOptions(){clearDownload();if(activePartBox){activePartBox.hidden=true;activePartBox.replaceChildren();}activePartBox=null;}
function closeDelete(){if(deletePanel)deletePanel.hidden=true;if(deleteButton)deleteButton.setAttribute("aria-expanded","false");deletePanel=deleteButton=null;}
function closePanels(){stopPlayback();closeDownloadOptions();closeDelete();}
function createCardPlayback(m,play){
 const row=document.createElement("div"),meterBox=document.createElement("div"),time=document.createElement("span");
 row.className="library-playback-row";row.hidden=true;
 meterBox.className="record-meter";meterBox.setAttribute("aria-hidden","true");
 const meter=Array.from({length:METER_SEGMENTS},()=>{const e=document.createElement("span");meterBox.append(e);return e;});drawDbMeter(meter,-90);
 time.className="library-playback-time";time.setAttribute("aria-label","Elapsed playback time / total recording duration");time.textContent="00:00 / "+recordingDuration(m);row.append(meterBox,time);
 return {m,play,row,meter,time};
}
async function ranges(m,signal){return m.bytes<=WAV_MAX_DATA?[{startChunk:0,endChunk:m.chunkCount,bytes:m.bytes}]:planWavParts(db,m.id,{signal});}
async function loadPart(version){
 const card=active,signal=playJob.signal,p=partPlan[partIndex];
 const {blob,envelope:levels}=await loadLibraryPlaybackPart(db,card.m,p,{signal});
 if(version!==playVersion||closed)return;
 releaseAudio();envelope=levels;playUrl=URL.createObjectURL(blob);audio.src=playUrl;
 try{await audio.play();if(version!==playVersion)return;started=true;timer=setInterval(tick,50);tick();}
 catch(e){if(version!==playVersion)return;playing=false;card.play.textContent="Playback";status.textContent="Audio is ready. Select Playback again to start.";}
}
async function togglePlayback(card){
 if(busy||closed||!db)return;
 closeDelete();
 if(active===card){
  if(playing){stopPlayback();return;}
  if(playUrl){playing=true;card.play.textContent="Stop Playback";const v=playVersion;try{await audio.play();if(v!==playVersion)return;started=true;timer=setInterval(tick,50);tick();}catch{if(v===playVersion){stopPlayback();status.textContent="Playback could not start.";}}return;}
 }
 stopPlayback();active=card;playing=true;card.play.textContent="Stop Playback";card.row.hidden=false;card.time.textContent="00:00 / "+recordingDuration(card.m);status.textContent="Preparing recording…";
 const v=playVersion;playJob=new AbortController();
 try{const plan=await libraryPlaybackPlan(db,card.m,{signal:playJob.signal});if(v!==playVersion||closed)return;partPlan=plan.parts;playbackDuration=plan.seconds;playbackKind=plan.kind;card.time.textContent="00:00 / "+playbackTime(playbackDuration);await loadPart(v);if(v===playVersion&&started)status.textContent="Playing "+(playbackKind==="processed"?"processed recording: ":"original recording: ")+card.m.title+"."; }
 catch(e){if(v===playVersion){stopPlayback();status.textContent=e.message||"Playback failed.";}}
}
audio.addEventListener("timeupdate",tick);
audio.addEventListener("pause",()=>{if(started&&playing&&audio.paused&&!audio.ended)stopPlayback();});
audio.addEventListener("ended",async()=>{if(!active||!playing||!started)return;const v=playVersion;offset+=partPlan[partIndex].seconds;if(++partIndex>=partPlan.length){stopPlayback();status.textContent="Playback finished.";return;}try{await loadPart(v);}catch(e){if(v===playVersion){stopPlayback();status.textContent=e.message;}}});
audio.addEventListener("error",()=>{if(active&&playUrl){stopPlayback();status.textContent="Playback failed.";}});
// Filters require a complete verified WAV. Filename edits are independent.
function saveIsCurrent(m){const info=folderSaver.info();return Boolean(info.name)&&info.permission!=="denied"&&isSaveCurrent(m);}
function updateSave(save,m){if(!save||save.getAttribute("aria-busy")==="true")return;const current=saveIsCurrent(m);save.setAttribute("aria-disabled",String(!m.frames||current));save.title=current?"All files saved. Edit to enable Save again.":"";}
function updateEdit(edit,m){
 const saved=recordingStatus(m).saved;edit.disabled=!saved;edit.replaceChildren(document.createTextNode("Filters"));
 if(!saved){const tip=document.createElement("span");tip.className="library-edit-tip";tip.textContent="Save file before editing";edit.append(tip);edit.title=tip.textContent;edit.setAttribute("aria-label","Filters — save file before editing");}
 else{edit.removeAttribute("title");edit.removeAttribute("aria-label");}
}
function setSaveProgress(link,saving){
 if(!link)return;
 if(saving){
  const label=document.createElement("span");label.className="library-saving-label";label.textContent="Saving Files...";
  link.replaceChildren(label);link.setAttribute("aria-busy","true");link.setAttribute("aria-disabled","true");
 }else{
  link.removeAttribute("aria-busy");link.removeAttribute("aria-disabled");link.textContent=link.dataset.label||"Save";
 }
}
async function prepareDownload(m,link,partBox,selectedRange=null,index){
 if(busy||closed||!db)return;
 // Open the directory picker from the original user gesture, before the
 // potentially lengthy PCM-to-WAV preparation. Retain the granted parent.
 clearDownload();downloadLink=link;const v=downloadVersion;downloadJob=new AbortController();const signal=downloadJob.signal;
 busy=true;setSaveProgress(link,true);status.textContent="Preparing original WAV…";
 let ready=false;
 try{
  if(folderSaver.supported&&fallbackRecordingId!==m.id){const folder=await folderSaver.ensureFolder();if(v!==downloadVersion||closed)return;if(!folder){status.textContent="Folder access is needed. Select Save again.";clearDownload();return;}}
  const plan=selectedRange?[selectedRange]:await ranges(m,signal);if(v!==downloadVersion||closed)return;
  if(!selectedRange&&plan.length>1){
   partBox.replaceChildren();partBox.hidden=false;const label=document.createElement("span");label.textContent="Save each WAV part:";partBox.append(label);
   for(let i=0;i<plan.length;i++){
    const a=document.createElement("a");a.className="button";a.href="#";a.textContent="Save Part "+(i+1);a.dataset.label=a.textContent;
    a.addEventListener("click",e=>{if(a.hasAttribute("download")){void saveReady(e);return;}e.preventDefault();if(!busy&&!closed)void prepareDownload(m,a,partBox,plan[i],i+1);});partBox.append(a);
   }
   clearDownload();status.textContent="Choose each WAV part to save the complete recording.";return;
  }
  const wav=await buildOriginalWav(db,m.id,{...plan[0],signal});if(v!==downloadVersion||closed)return;
  preparedWav=wav.blob;preparedRange={id:m.id,startChunk:wav.startChunk,endChunk:wav.endChunk};preparedName=deviceWavFilename(m.title,index);
  downloadUrl=URL.createObjectURL(wav.blob);link.href=downloadUrl;link.download=preparedName;setSaveProgress(link,false);nativeFallback=fallbackRecordingId===m.id;
  link.textContent=index?"Save Part "+index:"Save";
  status.textContent="Audio ready. Select Save if your browser requires another click.";ready=true;
 }catch(e){if(v===downloadVersion){status.textContent=e?.name==="AbortError"?"Saving cancelled. The browser copy is unchanged.":e.message||"Could not prepare the file for saving.";clearDownload();}}
 finally{busy=false;}
 // Directory handles already have permission; use them immediately. A
 // native download or file-picker-only browser may need a fresh gesture.
 if(ready&&!closed&&v===downloadVersion&&(folderSaver.supported&&!nativeFallback||navigator.userActivation?.isActive))link.click();
}
function updateLocation(button,m){if(!button)return;const available=canBrowseSavedLocation(m.deviceCopy);button.disabled=!available;button.title=available?"Browse the saved recording folder":"Save the recording to browse its file location.";}
function render(){
 const totals=libraryTotals(items);$("library-total-count").textContent=totals.count;$("library-total-time").textContent=playbackTime(totals.seconds);$("library-saved-time").textContent=playbackTime(totals.savedSeconds);$("library-total-size").textContent=formatBytes(totals.bytes);
 list.replaceChildren();const rows=sortedRecordings(items,$("library-sort").value,$("library-filter").value);
 for(const m of rows){
  const card=document.createElement("article"),p=document.createElement("p"),tag=document.createElement("div"),actions=document.createElement("div");card.className="library-card";p.className="library-meta";p.textContent=new Date(m.createdAt).toLocaleString()+" · "+recordingDuration(m)+" · "+formatBytes(m.bytes)+(m.status==="interrupted"?" · Recovered":"");
  tag.className="recording-status-row";tag.dataset.statusFor=m.id;tag.setAttribute("aria-label","Recording status");renderStatusRow(tag,m);
  actions.className="library-actions";
  const play=button("Playback",()=>void togglePlayback(player));play.dataset.mediaControl="playback";play.dataset.mediaIcon="play";play.disabled=!m.frames;
  const player=createCardPlayback(m,play),partBox=document.createElement("div");partBox.className="library-download-parts";partBox.hidden=true;
  const download=document.createElement("a");download.className="button";download.href="#";download.textContent="Save";download.dataset.label="Save";
  download.dataset.saveFor=m.id;updateSave(download,m);
  download.addEventListener("click",e=>{
   if(busy||closed||!m.frames||saveIsCurrent(m)){e.preventDefault();return;}
   if(download.hasAttribute("download")){void saveReady(e);return;}
   e.preventDefault();closeDelete();closeDownloadOptions();activePartBox=partBox;void prepareDownload(m,download,partBox);
  });
  const editAudio=button("Filters",()=>{if(busy||closed||!recordingStatus(m).saved)return;closePanels();window.location.assign("post-processing.html#id="+encodeURIComponent(m.id));});
  editAudio.dataset.editFor=m.id;updateEdit(editAudio,m);
  const titleEditor=createFilenameEditor(m,{canEdit:()=>!busy&&!closed&&Boolean(db),onError:e=>{status.textContent=e.message||"File name not saved.";},save:async value=>{
   busy=true;
   try{const saved=await db.updateRecording(m.id,{title:value});m.title=saved.title;m.updatedAt=saved.updatedAt;updateSave(download,m);status.textContent="File name saved. Select Save to update the device files.";void refreshBackupStatus(db,$("library-backup-status"));return m.title;}
   finally{busy=false;void acapela.run();}
  }});
  const location=button("Open File Location",async()=>{
   if(busy||closed)return;
   try{const result=await browseSavedLocation(m.deviceCopy);if(result==="unavailable")status.textContent="File location browsing is unavailable. Save the recording in Chrome or Edge.";}
   catch(e){status.textContent="Could not browse the saved folder. Check folder access or use File Explorer.";}
  });
  location.dataset.locationFor=m.id;updateLocation(location,m);titleEditor.row.append(location);
  const confirmRow=document.createElement("div");confirmRow.className="library-download-options library-inline-delete";confirmRow.id="delete-options-"+m.id;confirmRow.hidden=true;
  const warning=document.createElement("p");warning.textContent="Permanently delete this recording and any verified audio files saved by the studio? This cannot be undone.";
  const keep=button("Cancel",()=>{closeDelete();remove.focus();});
  const confirm=button("Confirm Delete",()=>{if(busy||closed||deletePanel!==confirmRow||confirmRow.hidden)return;void mutate(async()=>{const copies=await db.getRecordingStatuses([m.id]);await deleteDeviceWavs({store:db,record:m,copy:copies[m.id],folderSaver});let mp3Device;const removeProcessed=async()=>{mp3Device=await db.getProcessedDevice(m.id);await deleteProcessedDevice(mp3Device);await db.deleteRecording(m.id);transcriptionDrafts.delete(m.id);categoryDrafts.delete(m.id);};if(navigator.locks)await navigator.locks.request("alsvoice-processed-device-"+m.id,removeProcessed);else await removeProcessed();return hasDeviceCopy(copies[m.id])||mp3Device?"Recording and its verified device audio files deleted.":"Recording deleted from My Recordings. Any unverified device files must be deleted separately.";});});
  confirmRow.append(warning,keep,confirm);
  const remove=button("Delete",()=>{if(busy||closed)return;const wasOpen=deletePanel===confirmRow&&!confirmRow.hidden;closeDelete();closeDownloadOptions();if(wasOpen)return;stopPlayback();deletePanel=confirmRow;deleteButton=remove;confirmRow.hidden=false;remove.setAttribute("aria-expanded","true");});
  remove.setAttribute("aria-controls",confirmRow.id);remove.setAttribute("aria-expanded","false");
  const transcription=createTranscriptionField(m,{drafts:transcriptionDrafts,retry:async()=>{const updated=await db.retryTranscription(m.id);if(updated){m.transcriptionState=updated.transcriptionState;transcription.updateTranscription(updated);void queue.run();}},save:async value=>{
   if(busy||closed||!db)throw Error("Please finish the current action and try again.");
   busy=true;
   try{const saved=await db.updateRecording(m.id,{transcription:value});m.transcription=saved.transcription;m.transcriptionState=saved.transcriptionState;m.updatedAt=saved.updatedAt;updateSave(download,m);void refreshBackupStatus(db,$("library-backup-status"));}
   finally{busy=false;void acapela.run();}
  }});
  const categories=createCategoryField(m,{drafts:categoryDrafts,getTags:()=>items.flatMap(r=>r.categories||[]),save:async value=>{
   if(busy||closed||!db)throw Error("Please finish the current action and try again.");
   busy=true;
   try{const saved=await db.updateRecording(m.id,{categories:value});m.categories=saved.categories;m.updatedAt=saved.updatedAt;updateSave(download,m);void refreshBackupStatus(db,$("library-backup-status"));return saved.categories;}
   finally{busy=false;void acapela.run();}
  }});
  transcription.dataset.transcriptionFor=m.id;const progress=transcriptionProgressById.get(m.id);if(progress)transcription.setProgress(transcriptionProgress(progress),progress.stage);actions.append(play,download,editAudio,remove);card.append(titleEditor.row,p,tag,transcription,categories,actions,player.row,partBox,confirmRow);list.append(card);
 }
 status.textContent=rows.length?rows.length+" of "+totals.count+" recordings · "+totals.savedCount+" saved to device.":totals.count?"No recordings match this filter.":"No saved recordings yet.";
}
async function refresh(){const rows=await db.list();const copies=await db.getRecordingStatuses(rows.map(m=>m.id));if(closed)return;items=savedRecordings(rows).map(m=>({...m,deviceCopy:copies[m.id]}));render();void refreshBackupStatus(db,$("library-backup-status"));void queue.run();void acapela.run();}
async function load(){
 const version=++loadVersion;
 try{const connection=await openRecordingStore({onVersionChange:()=>{void queue.stop();closePanels();db=null;status.textContent="Storage changed. Reload this page.";}});if(closed||version!==loadVersion){connection.close();return;}db?.close();db=connection;await folderSaver.load();await refresh();}catch(e){if(!closed&&version===loadVersion)status.textContent=e.message||"Cannot open local storage.";}
}
async function mutate(action){
 if(busy||closed||!db)return;busy=true;
 try{closePanels();const result=await action();await refresh();if(!closed){status.textContent=result;$("library-sort").focus();}}
 catch(e){if(!closed)status.textContent=e.message||"Change not saved.";}
 finally{busy=false;}
}
for(const id of ["library-sort","library-filter"])$(id).addEventListener("change",()=>{if(!busy){closePanels();render();}});
window.addEventListener("pagehide",()=>{closed=true;transcriptionProgressById.clear();loadVersion++;closePanels();const connection=db;db=null;void queue.stop().finally(()=>connection?.close());});window.addEventListener("pageshow",e=>{if(e.persisted){closed=false;busy=false;void load();}});void load();



// A different tab may finish a queued recording. Update only the field,
 // preserving playback and any open transcription editor.
async function syncPendingTranscripts(){
 if(closed||!db||document.hidden||busy)return;
 const copies=await db.getRecordingStatuses(items.map(m=>m.id)).catch(()=>null);
 if(!copies||closed||busy)return;
 for(const item of items){item.deviceCopy=copies[item.id];updateSave(list.querySelector('[data-save-for="'+item.id+'"]'),item);const row=list.querySelector('[data-status-for="'+item.id+'"]');if(row)renderStatusRow(row,item);const edit=list.querySelector('[data-edit-for="'+item.id+'"]');if(edit)updateEdit(edit,item);updateLocation(list.querySelector('[data-location-for="'+item.id+'"]'),item);}
 for(const item of items.filter(needsTranscription)){
  try{const latest=await db.get(item.id);if(closed||!latest)continue;
   if(latest.transcriptionState!==item.transcriptionState||latest.transcription!==item.transcription){
    Object.assign(item,{transcription:latest.transcription,transcriptionState:latest.transcriptionState,updatedAt:latest.updatedAt});updateSave(list.querySelector('[data-save-for="'+item.id+'"]'),item);fieldFor(item.id)?.updateTranscription(latest);
    void refreshBackupStatus(db,$("library-backup-status"));
   }
  }catch{}
 }
 void queue.run();
}
setInterval(()=>void syncPendingTranscripts(),5000);
document.addEventListener("visibilitychange",()=>{if(document.hidden)void queue.stop();else{void queue.run();void folderSaver.load().then(()=>{if(!closed&&!busy)for(const m of items)updateSave(list.querySelector('[data-save-for="'+m.id+'"]'),m);});}});
