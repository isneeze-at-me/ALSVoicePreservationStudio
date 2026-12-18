import {renderStatusRow,recordingStatus} from "./recording-status.js?v=auto-mp3-1";
import {drawDbMeter,meterPeakDb,METER_SEGMENTS} from "./db-meter.js?v=1";
import {openRecordingStore} from "./recording-storage.js?v=reuse-processed-1";
import {refreshBackupStatus} from "./backup-history.js";
import {recordingDuration} from "./recovery.js";
import {planWavParts,buildOriginalWav,deviceWavFilename,WAV_MAX_DATA} from "./wav-export.js?v=clean-wav-name-1";
import {playbackEnvelope,playbackPeak,playbackTime} from "./playback-meter.js?v=2";
import {canVerifySave,saveRecordingWav,confirmNativeWav,createFolderSaver} from "./device-save.js?v=clean-wav-name-1";
import {processedFilename,saveProcessedDevice,deleteProcessedDevice} from "./processed-device.js?v=auto-device-mp3-1";
import {deleteDeviceWavs,hasDeviceCopy} from "./device-delete.js?v=combined-delete-1";
import {savedRecordings,libraryTotals,sortedRecordings,formatBytes} from "./library-model.js?v=auto-mp3-1";
const $=id=>document.getElementById(id),status=$("library-status"),list=$("library-list"),audio=$("library-audio");
let db=null,closed=false,items=[],busy=false,deletePanel=null,deleteButton=null,loadVersion=0;
let active=null,playJob=null,playVersion=0,playUrl=null,timer=null,playing=false,started=false,envelope=null,partPlan=[],partIndex=0,offset=0;
const folderSaver=createFolderSaver(()=>db);
const nativeRequests=new Set();
async function saveReady(event){
 if(busy||closed||!preparedWav){event.preventDefault();return;}
 const part=preparedRange,item=items.find(m=>m.id===part.id);
 if(!canVerifySave(folderSaver)||nativeFallback){
  status.textContent="Save requested. Verify the saved file.";
  if(!confirmNativeWav(item?.deviceCopy,part,nativeRequests)){event.preventDefault();status.textContent="Saving cancelled. The browser copy is unchanged.";}
  fallbackRecordingId=null;hideDownloadOptions();return;
 }
 event.preventDefault();busy=true;const v=downloadVersion;
 function fallback(){if(v!==downloadVersion||closed)return;nativeFallback=true;fallbackRecordingId=part.id;status.textContent="File save could not be verified. Open Save again to use your browser’s normal save option.";}
 try{
  const outcome=await saveRecordingWav({folder:folderSaver,blob:preparedWav,filename:preparedName,store:db,range:part,copy:item?.deviceCopy});
  if(closed||v!==downloadVersion)return;
  if(outcome.result==="verified"){
   if(outcome.statusWarning){status.textContent="WAV saved and verified, but My Recordings could not be updated.";return;}
   if(outcome.duplicate){closePanels();await refresh();if(!closed)status.textContent="Extra WAV saved and added to My Recordings.";return;}
   if(item&&outcome.copy&&outcome.copy.recordingTitle&&item.title!==outcome.copy.recordingTitle){closePanels();await refresh();if(!closed)status.textContent="WAV saved and verified on your device.";return;}
   if(item&&outcome.copy){item.deviceCopy={...item.deviceCopy,...outcome.copy};const row=list.querySelector('[data-status-for="'+item.id+'"]');if(row)renderStatusRow(row,item);$("library-saved-time").textContent=playbackTime(libraryTotals(items).savedSeconds);if($("library-filter").value==="unsaved"&&recordingStatus(item).saved){closePanels();render();}}
   status.textContent="WAV saved and verified on your device.";
  }else if(outcome.result==="cancelled")status.textContent="Saving cancelled. The browser copy is unchanged.";
  else if(outcome.result==="existing")status.textContent="That file already exists. Open Save again and choose a different name.";
  else if(outcome.result==="permission-required")status.textContent="Folder access is needed. Open Save again to choose a location.";
  else fallback();
 }catch{fallback();}finally{if(!closed&&v===downloadVersion)closeDownloadOptions();busy=false;}
}
let preparedWav=null,preparedName=null,preparedRange=null,nativeFallback=false,fallbackRecordingId=null;
let mp3Url=null,mp3Artifact=null,mp3Prior=null;
let downloadJob=null,downloadVersion=0,downloadUrl=null,downloadLink=null,formatPanel=null,formatButton=null;
const button=(label,action)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",action);return b;};
function meterLevel(card,peak){
 drawDbMeter(card.meter,meterPeakDb(peak));
}
function tick(){if(active&&playing){active.time.textContent=playbackTime(offset+audio.currentTime)+" / "+recordingDuration(active.m);meterLevel(active,playbackPeak(envelope,audio.currentTime));}}
function releaseAudio(){clearInterval(timer);timer=null;started=false;audio.pause();audio.removeAttribute("src");audio.load();if(playUrl)URL.revokeObjectURL(playUrl);playUrl=null;envelope=null;}
function stopPlayback(){playVersion++;playJob?.abort();playJob=null;playing=false;releaseAudio();if(active){active.play.textContent="Playback";active.row.hidden=true;meterLevel(active,0);}active=null;partPlan=[];partIndex=0;offset=0;}
function clearDownload(){nativeFallback=false;preparedWav=preparedName=preparedRange=null;downloadVersion++;downloadJob?.abort();downloadJob=null;if(downloadLink){downloadLink.removeAttribute("aria-disabled");downloadLink.removeAttribute("download");downloadLink.setAttribute("href","#");downloadLink.textContent=downloadLink.dataset.label||"Save";}if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=null;downloadLink=null;}
function hideDownloadOptions(){if(mp3Url){const url=mp3Url;setTimeout(()=>URL.revokeObjectURL(url),1000);}mp3Url=null;mp3Artifact=mp3Prior=null;if(formatPanel)formatPanel.hidden=true;if(formatButton)formatButton.setAttribute("aria-expanded","false");formatPanel=formatButton=null;}
function closeDownloadOptions(){clearDownload();hideDownloadOptions();}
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
 const wav=await buildOriginalWav(db,card.m.id,{...p,signal});
 const levels=await playbackEnvelope(wav,{signal});
 if(version!==playVersion||closed)return;
 releaseAudio();envelope=levels;playUrl=URL.createObjectURL(wav.blob);audio.src=playUrl;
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
 try{partPlan=await ranges(card.m,playJob.signal);if(v!==playVersion)return;await loadPart(v);if(v===playVersion&&started)status.textContent="Playing "+card.m.title+".";}
 catch(e){if(v===playVersion){stopPlayback();status.textContent=e.message||"Playback failed.";}}
}
audio.addEventListener("timeupdate",tick);
audio.addEventListener("pause",()=>{if(started&&playing&&audio.paused&&!audio.ended)stopPlayback();});
audio.addEventListener("ended",async()=>{if(!active||!playing||!started)return;const v=playVersion;offset+=partPlan[partIndex].bytes/2/active.m.sampleRate;if(++partIndex>=partPlan.length){stopPlayback();status.textContent="Playback finished.";return;}try{await loadPart(v);}catch(e){if(v===playVersion){stopPlayback();status.textContent=e.message;}}});
audio.addEventListener("error",()=>{if(active&&playUrl){stopPlayback();status.textContent="Playback failed.";}});
async function prepareDownload(m,link,partBox){
 if(busy||closed||!db)return;
 clearDownload();downloadLink=link;const v=downloadVersion;downloadJob=new AbortController();const signal=downloadJob.signal;
 link.textContent="Preparing…";link.setAttribute("aria-disabled","true");status.textContent="Preparing original WAV…";
 try{await folderSaver.load();if(v!==downloadVersion||closed)return;const plan=await ranges(m,signal);if(v!==downloadVersion)return;
  if(plan.length>1){partBox.replaceChildren();partBox.hidden=false;const label=document.createElement("span");label.textContent="Save each part:";partBox.append(label);
   for(let i=0;i<plan.length;i++){const a=document.createElement("a");a.className="button";a.href="#";a.textContent="Part "+(i+1);a.dataset.label=a.textContent;a.addEventListener("click",e=>{if(a.hasAttribute("download")){void saveReady(e);return;}e.preventDefault();if(!busy&&!closed&&a.getAttribute("aria-disabled")!=="true")void downloadPart(m,a,plan[i],i+1);});partBox.append(a);}
   link.textContent=link.dataset.label||"Original WAV";link.removeAttribute("aria-disabled");status.textContent="Choose each WAV part to save the complete recording.";return;
  }
  await readyDownload(m,link,plan[0],undefined,v,signal);
 }catch(e){if(v===downloadVersion){link.textContent=link.dataset.label||"Original WAV";link.removeAttribute("aria-disabled");status.textContent=e.message||"Could not prepare the file for saving.";}}
}
async function downloadPart(m,link,range,index){
 clearDownload();downloadLink=link;const v=downloadVersion;downloadJob=new AbortController();link.textContent="Preparing…";link.setAttribute("aria-disabled","true");
 try{await readyDownload(m,link,range,index,v,downloadJob.signal);}catch(e){if(v===downloadVersion){link.removeAttribute("aria-disabled");link.textContent="Part "+index;status.textContent=e.message;}}
}
async function readyDownload(m,link,range,index,v,signal){
 const wav=await buildOriginalWav(db,m.id,{...range,signal});if(v!==downloadVersion||closed)return;
 preparedWav=wav.blob;preparedRange={id:m.id,startChunk:wav.startChunk,endChunk:wav.endChunk};preparedName=deviceWavFilename(m.title,index);downloadUrl=URL.createObjectURL(wav.blob);link.href=downloadUrl;link.download=deviceWavFilename(m.title,index);link.removeAttribute("aria-disabled");nativeFallback=fallbackRecordingId===m.id;link.textContent=nativeFallback?"Save WAV to Device":index?"Save Part "+index:(link.dataset.label||"Original WAV");status.textContent="WAV ready. Select the WAV button to save a copy to your device.";
}
function render(){
 const totals=libraryTotals(items);$("library-total-count").textContent=totals.count;$("library-total-time").textContent=playbackTime(totals.seconds);$("library-saved-time").textContent=playbackTime(totals.savedSeconds);$("library-total-size").textContent=formatBytes(totals.bytes);
 list.replaceChildren();const rows=sortedRecordings(items,$("library-sort").value,$("library-filter").value);
 for(const m of rows){
  const card=document.createElement("article"),h=document.createElement("h2"),p=document.createElement("p"),tag=document.createElement("div"),actions=document.createElement("div");card.className="library-card";h.textContent=m.title;p.className="library-meta";p.textContent=new Date(m.createdAt).toLocaleString()+" · "+recordingDuration(m)+" · "+formatBytes(m.bytes)+(m.status==="interrupted"?" · Recovered":"");
  tag.className="recording-status-row";tag.dataset.statusFor=m.id;tag.setAttribute("aria-label","Recording status");renderStatusRow(tag,m);
  actions.className="library-actions";
  const play=button("Playback",()=>void togglePlayback(player));play.disabled=!m.frames;
  const player=createCardPlayback(m,play),partBox=document.createElement("div");partBox.className="library-download-parts";partBox.hidden=true;
  const formats=document.createElement("div");formats.className="library-download-options";formats.hidden=true;formats.id="download-options-"+m.id;
  const wav=document.createElement("a");wav.className="button";wav.href="#";wav.textContent="Original WAV";wav.dataset.label=wav.textContent;
  wav.addEventListener("click",e=>{if(wav.hasAttribute("download")){void saveReady(e);return;}e.preventDefault();if(!busy&&!closed&&m.frames&&wav.getAttribute("aria-disabled")!=="true"&&partBox.hidden)void prepareDownload(m,wav,partBox);void prepareMp3();});
  const mp3=document.createElement("a");mp3.className="button";mp3.textContent="Post-processed MP3";mp3.href="#";mp3.setAttribute("aria-disabled","true");mp3.setAttribute("aria-describedby","mp3-note-"+m.id);
  const note=document.createElement("p");note.id="mp3-note-"+m.id;note.className="muted";note.textContent="Process the recording to create an MP3.";note.hidden=recordingStatus(m).processed;
  mp3.addEventListener("click",async e=>{
   if(busy||closed||!mp3Artifact||formatPanel!==formats||mp3.getAttribute("aria-disabled")==="true"){e.preventDefault();return;}
   if(!canVerifySave(folderSaver)){status.textContent="Save requested. Verify the MP3 on your device.";hideDownloadOptions();return;}
   e.preventDefault();busy=true;
   try{const save=async()=>{const latest=await db.getProcessedAudio(m.id);if(latest?.token!==mp3Artifact.token)throw Error("Processing changed. Open Save again.");const prior=await db.getProcessedDevice(m.id);const file=await saveProcessedDevice({folderSaver,artifact:latest,prior,filename:processedFilename(m.title)});if(file){await db.recordProcessedDevice(m.id,{...file,token:latest.token});status.textContent="Processed MP3 saved and verified on your device.";}else status.textContent="Saving cancelled.";};if(navigator.locks)await navigator.locks.request("alsvoice-processed-device-"+m.id,save);else await save();}
   catch(error){status.textContent=error.message||"MP3 could not be saved.";}
   finally{closeDownloadOptions();busy=false;}
  });
  async function prepareMp3(){
   mp3.setAttribute("aria-disabled","true");mp3.removeAttribute("download");mp3.href="#";
   if(!recordingStatus(m).processed)return;const v=downloadVersion;
   try{const [artifact,prior]=await Promise.all([db.getProcessedAudio(m.id),db.getProcessedDevice(m.id)]);if(closed||v!==downloadVersion||formatPanel!==formats||!artifact)return;mp3Artifact=artifact;mp3Prior=prior;mp3Url=URL.createObjectURL(artifact.blob);mp3.href=mp3Url;mp3.download=processedFilename(m.title);mp3.removeAttribute("aria-disabled");}
   catch{if(formatPanel===formats)status.textContent="Processed MP3 is unavailable.";}
  }
  formats.append(wav,mp3,note,partBox);
  const download=button("Save",()=>{if(busy||closed||!m.frames)return;const wasOpen=formatPanel===formats&&!formats.hidden;closeDelete();closeDownloadOptions();if(wasOpen)return;partBox.replaceChildren();partBox.hidden=true;formatPanel=formats;formatButton=download;formats.hidden=false;download.setAttribute("aria-expanded","true");void prepareDownload(m,wav,partBox);void prepareMp3();});
  download.disabled=!m.frames;download.setAttribute("aria-expanded","false");download.setAttribute("aria-controls",formats.id);
  const editAudio=button("Edit",()=>{if(busy||closed)return;closePanels();window.location.assign("post-processing.html#id="+encodeURIComponent(m.id));});
  const confirmRow=document.createElement("div");confirmRow.className="library-download-options library-inline-delete";confirmRow.id="delete-options-"+m.id;confirmRow.hidden=true;
  const warning=document.createElement("p");warning.textContent="Permanently delete this recording and any verified audio files saved by the studio? This cannot be undone.";
  const keep=button("Cancel",()=>{closeDelete();remove.focus();});
  const confirm=button("Confirm Delete",()=>{if(busy||closed||deletePanel!==confirmRow||confirmRow.hidden)return;void mutate(async()=>{const copies=await db.getRecordingStatuses([m.id]);await deleteDeviceWavs({store:db,record:m,copy:copies[m.id],folderSaver});let mp3Device;const removeProcessed=async()=>{mp3Device=await db.getProcessedDevice(m.id);await deleteProcessedDevice(mp3Device);await db.deleteRecording(m.id);};if(navigator.locks)await navigator.locks.request("alsvoice-processed-device-"+m.id,removeProcessed);else await removeProcessed();return hasDeviceCopy(copies[m.id])||mp3Device?"Recording and its verified device audio files deleted.":"Recording deleted from My Recordings. Any unverified device files must be deleted separately.";});});
  confirmRow.append(warning,keep,confirm);
  const remove=button("Delete",()=>{if(busy||closed)return;const wasOpen=deletePanel===confirmRow&&!confirmRow.hidden;closeDelete();closeDownloadOptions();if(wasOpen)return;stopPlayback();deletePanel=confirmRow;deleteButton=remove;confirmRow.hidden=false;remove.setAttribute("aria-expanded","true");});
  remove.setAttribute("aria-controls",confirmRow.id);remove.setAttribute("aria-expanded","false");
  actions.append(play,download,editAudio,remove);card.append(h,p,tag,actions,player.row,formats,confirmRow);list.append(card);
 }
 status.textContent=rows.length?rows.length+" of "+totals.count+" recordings · "+totals.savedCount+" saved to device.":totals.count?"No recordings match this filter.":"No saved recordings yet.";
}
async function refresh(){const rows=await db.list();const copies=await db.getRecordingStatuses(rows.map(m=>m.id));if(closed)return;items=savedRecordings(rows).map(m=>({...m,deviceCopy:copies[m.id]}));render();void refreshBackupStatus(db,$("library-backup-status"));}
async function load(){
 const version=++loadVersion;
 try{const connection=await openRecordingStore({onVersionChange:()=>{closePanels();db=null;status.textContent="Storage changed. Reload this page.";}});if(closed||version!==loadVersion){connection.close();return;}db?.close();db=connection;await folderSaver.load();await refresh();}catch(e){if(!closed&&version===loadVersion)status.textContent=e.message||"Cannot open local storage.";}
}
async function mutate(action){
 if(busy||closed||!db)return;busy=true;
 try{closePanels();const result=await action();await refresh();if(!closed){status.textContent=result;$("library-sort").focus();}}
 catch(e){if(!closed)status.textContent=e.message||"Change not saved.";}
 finally{busy=false;}
}
for(const id of ["library-sort","library-filter"])$(id).addEventListener("change",()=>{if(!busy){closePanels();render();}});
window.addEventListener("pagehide",()=>{closed=true;loadVersion++;closePanels();db?.close();db=null;});window.addEventListener("pageshow",e=>{if(e.persisted){closed=false;busy=false;void load();}});void load();


