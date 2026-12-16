import {openRecordingStore} from "./recording-storage.js?v=library-1";
import {recordingDuration} from "./recovery.js";
import {planWavParts,buildOriginalWav,wavFilename,createWavPreview} from "./wav-export.js";
import {playbackEnvelope,playbackPeak,playbackTime} from "./playback-meter.js?v=2";
import {savedRecordings,libraryTotals,sortedRecordings,formatBytes} from "./library-model.js";
const $=id=>document.getElementById(id),status=$("library-status"),list=$("library-list"),panel=$("library-review"),audio=$("library-audio"),download=$("library-download"),play=$("library-play"),select=$("library-part"),preview=createWavPreview(audio,download),edit=$("library-edit"),del=$("library-delete"),message=$("library-player-message");
const meter=[...$("library-meter").children];
meter.forEach((e,i)=>{const low=-60+i*2.5;e.dataset.zone=low+2.5<=-24?"yellow":low>=-6?"red":"green";});
let db=null,closed=false,job=null,generation=0,selected=null,parts=[],items=[],editing=null,deleting=null,busy=false,envelope=null,timer=null,playing=false,loaded=false,playAttempt=0,origin=null,loadVersion=0;
const button=(label,action)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",action);return b;};
function meterLevel(peak){const level=peak>0?Math.max(-60,20*Math.log10(peak)):-60;meter.forEach((e,i)=>e.classList.toggle("lit",level>-60+i*2.5));$("library-level").textContent=peak>0?level.toFixed(1)+" dBFS":"No signal";}
function tick(){if(playing){$("library-time").textContent=playbackTime(audio.currentTime);meterLevel(playbackPeak(envelope,audio.currentTime));}}
function stopPlayback(){playing=false;playAttempt++;clearInterval(timer);timer=null;audio.pause();try{audio.currentTime=0;}catch{}play.textContent="Playback";$("library-player-state").textContent="Ready";$("library-time").textContent="00:00";meterLevel(0);}
function clearAudio(){generation++;job?.abort();job=null;loaded=false;stopPlayback();preview.clear();envelope=null;play.setAttribute("aria-disabled","true");}
function clear(){clearAudio();panel.hidden=true;selected=null;parts=[];}
function closePanels(){clear();edit.hidden=true;del.hidden=true;editing=null;deleting=null;}
function restoreFocus(){if(origin?.isConnected)origin.focus();else $("library-sort").focus();origin=null;}
function render(){
 const totals=libraryTotals(items);$("library-total-count").textContent=totals.count;$("library-total-time").textContent=playbackTime(totals.seconds);$("library-approved-time").textContent=playbackTime(totals.approvedSeconds);$("library-total-size").textContent=formatBytes(totals.bytes);
 list.replaceChildren();const rows=sortedRecordings(items,$("library-sort").value,$("library-filter").value);
 for(const m of rows){
  const card=document.createElement("article"),h=document.createElement("h2"),p=document.createElement("p"),tag=document.createElement("p"),actions=document.createElement("div");card.className="library-card";h.textContent=m.title;p.className="library-meta";p.textContent=new Date(m.createdAt).toLocaleString()+" · "+recordingDuration(m)+" · "+formatBytes(m.bytes)+(m.status==="interrupted"?" · Recovered":"");
  tag.className="library-approval";tag.dataset.approved=String(m.approved===true);tag.textContent=m.approved===true?"Approved":"Not approved";
  actions.className="library-actions";
  const listen=button("Listen / Download",e=>void choose(m,e.currentTarget));listen.disabled=!m.frames;
  const approve=button(m.approved===true?"Remove Approval":"Approve",()=>void mutate(async()=>{await db.updateRecording(m.id,{approved:m.approved!==true});return m.approved===true?"Approval removed.":"Recording approved.";}));approve.disabled=!m.frames;approve.setAttribute("aria-pressed",String(m.approved===true));
  const rename=button("Rename",e=>{if(busy)return;closePanels();origin=e.currentTarget;editing=m;$("library-name").value=m.title;edit.hidden=false;$("library-edit-title").focus();});
  const remove=button("Delete",e=>{if(busy)return;closePanels();origin=e.currentTarget;deleting=m;$("library-delete-message").textContent='Delete "'+m.title+'"?';del.hidden=false;$("library-delete-title").focus();});remove.className="library-delete-action";
  actions.append(listen,approve,rename,remove);card.append(h,p,tag,actions);list.append(card);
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
async function choose(m,source){
 if(busy||closed||!db)return;
 closePanels();origin=source;const g=generation;job=new AbortController();const signal=job.signal;selected=m;panel.hidden=false;$("library-review-title").textContent=m.title;$("library-review-title").focus();message.textContent="Preparing original audio…";$("library-parts").hidden=true;
 try{const p=await planWavParts(db,m.id,{signal});if(closed||g!==generation)return;parts=p;select.replaceChildren();p.forEach((_,i)=>{const o=document.createElement("option");o.value=String(i);o.textContent="Part "+(i+1)+" of "+p.length;select.append(o);});$("library-parts").hidden=p.length===1;await build(0,g,signal);}catch(e){if(g===generation&&!closed)message.textContent=e.message;}
}
async function build(i,g,signal){
 const m=selected,p=parts[i];if(!m||!p)return;message.textContent="Preparing original audio…";const w=await buildOriginalWav(db,m.id,{...p,signal});const levels=await playbackEnvelope(w,{signal});if(g!==generation||closed)return;envelope=levels;preview.load(w.blob,wavFilename(m.title,m.id,parts.length>1?i+1:undefined));loaded=true;play.setAttribute("aria-disabled","false");message.textContent="Original WAV ready.";
}
$("library-prepare").addEventListener("click",async()=>{if(!selected||busy)return;clearAudio();job=new AbortController();const g=generation;try{await build(Number(select.value),g,job.signal);}catch(e){if(g===generation)message.textContent=e.message;}});
select.addEventListener("change",()=>{clearAudio();message.textContent="Prepare the selected part.";});
play.addEventListener("click",()=>{if(!loaded||busy)return;if(playing){stopPlayback();return;}playing=true;const a=++playAttempt;play.textContent="Stop Playback";$("library-player-state").textContent="Playback";tick();timer=setInterval(tick,50);try{Promise.resolve(audio.play()).catch(()=>{if(a===playAttempt&&playing){stopPlayback();message.textContent="Playback unavailable. Download the WAV.";}});}catch{stopPlayback();message.textContent="Playback unavailable. Download the WAV.";}});
audio.addEventListener("timeupdate",tick);audio.addEventListener("ended",stopPlayback);audio.addEventListener("error",()=>{if(loaded){stopPlayback();message.textContent="Playback failed.";}});download.addEventListener("click",()=>{message.textContent="Download requested. Verify the saved file.";});
$("library-close-player").addEventListener("click",()=>{clear();restoreFocus();});
window.addEventListener("pagehide",()=>{closed=true;loadVersion++;closePanels();db?.close();db=null;});window.addEventListener("pageshow",e=>{if(e.persisted){closed=false;busy=false;void load();}});void load();
