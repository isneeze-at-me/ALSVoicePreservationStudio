import {openRecordingStore} from "./recording-storage.js?v=library-1";
import {recordingDuration} from "./recovery.js";
import {planWavParts,buildOriginalWav,wavFilename,WAV_MAX_DATA} from "./wav-export.js";
import {playbackEnvelope,playbackPeak,playbackTime} from "./playback-meter.js?v=2";
import {savedRecordings,libraryTotals,sortedRecordings,formatBytes} from "./library-model.js";
const $=id=>document.getElementById(id),status=$("library-status"),list=$("library-list"),audio=$("library-audio"),edit=$("library-edit"),del=$("library-delete");
let db=null,closed=false,items=[],editing=null,deleting=null,busy=false,origin=null,loadVersion=0;
let active=null,playJob=null,playVersion=0,playUrl=null,timer=null,playing=false,started=false,envelope=null,partPlan=[],partIndex=0,offset=0;
let downloadJob=null,downloadVersion=0,downloadUrl=null,downloadLink=null,formatPanel=null,formatButton=null;
const button=(label,action)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",action);return b;};
function meterLevel(card,peak){
 const level=peak>0?Math.max(-60,20*Math.log10(peak)):-60;
 card.meter.forEach((e,i)=>e.classList.toggle("lit",level>-60+i*2.5));
}
function tick(){if(active&&playing){active.time.textContent=playbackTime(offset+audio.currentTime)+" / "+recordingDuration(active.m);meterLevel(active,playbackPeak(envelope,audio.currentTime));}}
function releaseAudio(){clearInterval(timer);timer=null;started=false;audio.pause();audio.removeAttribute("src");audio.load();if(playUrl)URL.revokeObjectURL(playUrl);playUrl=null;envelope=null;}
function stopPlayback(){playVersion++;playJob?.abort();playJob=null;playing=false;releaseAudio();if(active){active.play.textContent="Playback";active.row.hidden=true;meterLevel(active,0);}active=null;partPlan=[];partIndex=0;offset=0;}
function clearDownload(){downloadVersion++;downloadJob?.abort();downloadJob=null;if(downloadLink){downloadLink.removeAttribute("download");downloadLink.setAttribute("href","#");downloadLink.textContent=downloadLink.dataset.label||"Download";}if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=null;downloadLink=null;}
function closeDownloadOptions(){clearDownload();if(formatPanel)formatPanel.hidden=true;if(formatButton)formatButton.setAttribute("aria-expanded","false");formatPanel=formatButton=null;}
function closePanels(){stopPlayback();closeDownloadOptions();edit.hidden=true;del.hidden=true;editing=null;deleting=null;}
function createCardPlayback(m,play){
 const row=document.createElement("div"),meterBox=document.createElement("div"),time=document.createElement("span");
 row.className="library-playback-row";row.hidden=true;
 meterBox.className="record-meter";meterBox.setAttribute("aria-hidden","true");
 const meter=Array.from({length:24},(_,i)=>{const e=document.createElement("span"),low=-60+i*2.5;e.dataset.zone=low+2.5<=-24?"yellow":low>=-6?"red":"green";meterBox.append(e);return e;});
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
 link.textContent="Preparing…";status.textContent="Preparing original WAV…";
 try{const plan=await ranges(m,signal);if(v!==downloadVersion)return;
  if(plan.length>1){partBox.replaceChildren();partBox.hidden=false;const label=document.createElement("span");label.textContent="Download each part:";partBox.append(label);
   for(let i=0;i<plan.length;i++){const a=document.createElement("a");a.className="button";a.href="#";a.textContent="Part "+(i+1);a.dataset.label=a.textContent;a.addEventListener("click",e=>{if(a.hasAttribute("download")){status.textContent="Download requested. Verify the saved file.";return;}e.preventDefault();void downloadPart(m,a,plan[i],i+1);});partBox.append(a);}
   link.textContent=link.dataset.label||"Original WAV";status.textContent="Choose each WAV part to save the complete recording.";return;
  }
  await readyDownload(m,link,plan[0],undefined,v,signal);
 }catch(e){if(v===downloadVersion){link.textContent=link.dataset.label||"Original WAV";status.textContent=e.message||"Download preparation failed.";}}
}
async function downloadPart(m,link,range,index){
 clearDownload();downloadLink=link;const v=downloadVersion;downloadJob=new AbortController();link.textContent="Preparing…";
 try{await readyDownload(m,link,range,index,v,downloadJob.signal);}catch(e){if(v===downloadVersion){link.textContent="Part "+index;status.textContent=e.message;}}
}
async function readyDownload(m,link,range,index,v,signal){
 const wav=await buildOriginalWav(db,m.id,{...range,signal});if(v!==downloadVersion||closed)return;
 downloadUrl=URL.createObjectURL(wav.blob);link.href=downloadUrl;link.download=wavFilename(m.title,m.id,index);link.textContent=index?"Save Part "+index:(link.dataset.label||"Original WAV");status.textContent="WAV ready. If the download does not begin, select the button again.";
 link.click();
}
function restoreFocus(){if(origin?.isConnected)origin.focus();else $("library-sort").focus();origin=null;}
function render(){
 const totals=libraryTotals(items);$("library-total-count").textContent=totals.count;$("library-total-time").textContent=playbackTime(totals.seconds);$("library-approved-time").textContent=playbackTime(totals.approvedSeconds);$("library-total-size").textContent=formatBytes(totals.bytes);
 list.replaceChildren();const rows=sortedRecordings(items,$("library-sort").value,$("library-filter").value);
 for(const m of rows){
  const card=document.createElement("article"),h=document.createElement("h2"),p=document.createElement("p"),tag=document.createElement("p"),actions=document.createElement("div");card.className="library-card";h.textContent=m.title;p.className="library-meta";p.textContent=new Date(m.createdAt).toLocaleString()+" · "+recordingDuration(m)+" · "+formatBytes(m.bytes)+(m.status==="interrupted"?" · Recovered":"");
  tag.className="library-approval";tag.dataset.approved=String(m.approved===true);tag.textContent=m.approved===true?"Approved":"Not approved";
  actions.className="library-actions";
  const play=button("Playback",()=>void togglePlayback(player));play.disabled=!m.frames;
  const player=createCardPlayback(m,play),partBox=document.createElement("div");partBox.className="library-download-parts";partBox.hidden=true;
  const formats=document.createElement("div");formats.className="library-download-options";formats.hidden=true;formats.id="download-options-"+m.id;
  const wav=document.createElement("a");wav.className="button";wav.href="#";wav.textContent="Original WAV";wav.dataset.label=wav.textContent;
  wav.addEventListener("click",e=>{if(wav.hasAttribute("download")){status.textContent="Download requested. Verify the saved file.";return;}e.preventDefault();if(!busy&&!closed&&m.frames)void prepareDownload(m,wav,partBox);});
  // MP3 is deliberately unavailable until a real post-processed derivative exists.
  const mp3=button("Post-processed MP3",()=>{});mp3.disabled=true;mp3.setAttribute("aria-describedby","mp3-note-"+m.id);
  const note=document.createElement("p");note.id="mp3-note-"+m.id;note.className="muted";note.textContent="MP3 will be available after post-processing is implemented.";
  formats.append(wav,mp3,note,partBox);
  const download=button("Download",()=>{if(busy||closed||!m.frames)return;const wasOpen=formatPanel===formats&&!formats.hidden;closeDownloadOptions();if(wasOpen)return;partBox.replaceChildren();partBox.hidden=true;formatPanel=formats;formatButton=download;formats.hidden=false;download.setAttribute("aria-expanded","true");});
  download.disabled=!m.frames;download.setAttribute("aria-expanded","false");download.setAttribute("aria-controls",formats.id);
  const approve=button(m.approved===true?"Remove Approval":"Approve",()=>void mutate(async()=>{await db.updateRecording(m.id,{approved:m.approved!==true});return m.approved===true?"Approval removed.":"Recording approved.";}));approve.disabled=!m.frames;approve.setAttribute("aria-pressed",String(m.approved===true));
  const rename=button("Rename",e=>{if(busy)return;closePanels();origin=e.currentTarget;editing=m;$("library-name").value=m.title;edit.hidden=false;$("library-edit-title").focus();});
  const remove=button("Delete",e=>{if(busy)return;closePanels();origin=e.currentTarget;deleting=m;$("library-delete-message").textContent='Delete "'+m.title+'"?';del.hidden=false;$("library-delete-title").focus();});remove.className="library-delete-action";
  actions.append(play,download,approve,rename,remove);card.append(h,p,tag,actions,player.row,formats);list.append(card);
 }
 status.textContent=rows.length?rows.length+" of "+totals.count+" recordings · "+totals.approvedCount+" approved.":totals.count?"No recordings match this filter.":"No saved recordings yet.";
}
async function refresh(){const rows=await db.list();if(closed)return;items=savedRecordings(rows);render();}
async function load(){
 const version=++loadVersion;
 try{const connection=await openRecordingStore({onVersionChange:()=>{closePanels();db=null;status.textContent="Storage changed. Reload this page.";}});if(closed||version!==loadVersion){connection.close();return;}db?.close();db=connection;await refresh();}catch(e){if(!closed&&version===loadVersion)status.textContent=e.message||"Cannot open local storage.";}
}
async function mutate(action){
 if(busy||closed||!db)return;busy=true;
 try{closePanels();const result=await action();await refresh();if(!closed){status.textContent=result;$("library-sort").focus();}}
 catch(e){if(!closed)status.textContent=e.message||"Change not saved.";}
 finally{busy=false;}
}
$("library-save-name").addEventListener("click",()=>{const m=editing,name=$("library-name").value.trim();if(!m)return;if(!name){status.textContent="Enter a recording name.";return;}void mutate(async()=>{await db.updateRecording(m.id,{title:name});return "Recording renamed.";});});
$("library-cancel-name").addEventListener("click",()=>{edit.hidden=true;editing=null;restoreFocus();});
$("library-cancel-delete").addEventListener("click",()=>{del.hidden=true;deleting=null;restoreFocus();});
$("library-confirm-delete").addEventListener("click",()=>{const m=deleting;if(!m)return;void mutate(async()=>{await db.deleteRecording(m.id);return "Recording permanently deleted.";});});
for(const id of ["library-sort","library-filter"])$(id).addEventListener("change",()=>{if(!busy){closePanels();render();}});
window.addEventListener("pagehide",()=>{closed=true;loadVersion++;closePanels();db?.close();db=null;});window.addEventListener("pageshow",e=>{if(e.persisted){closed=false;busy=false;void load();}});void load();
