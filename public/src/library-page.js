import {openRecordingStore} from "./recording-storage.js";
import {recordingDuration} from "./recovery.js";
import {planWavParts,buildOriginalWav,wavFilename,createWavPreview} from "./wav-export.js";
const $=id=>document.getElementById(id),status=$("library-status"),list=$("library-list"),panel=$("library-review"),audio=$("library-audio"),download=$("library-download"),play=$("library-play"),select=$("library-part"),preview=createWavPreview(audio,download);
let db=null,closed=false,job=null,generation=0,selected=null,parts=[];
function clear(){generation++;job?.abort();preview.clear();panel.hidden=true;selected=null;parts=[];}
async function load(){
 try{const connection=await openRecordingStore();if(closed){connection.close();return;}db=connection;const items=await db.list();if(closed)return;list.replaceChildren();
 const finished=items.filter(m=>["completed","interrupted"].includes(m.status));
 status.textContent=finished.length?finished.length+" saved recording"+(finished.length===1?"":"s")+".":"No saved recordings yet.";
 for(const m of finished){const card=document.createElement("article"),h=document.createElement("h3"),p=document.createElement("p"),b=document.createElement("button");h.textContent=m.title;p.textContent=recordingDuration(m)+" · "+new Date(m.createdAt).toLocaleString()+(m.status==="interrupted"?" · Recovered":"");b.type="button";b.textContent="Listen or Download";b.disabled=!m.frames;b.addEventListener("click",()=>void choose(m));card.append(h,p,b);list.append(card);}
 }catch(e){if(!closed)status.textContent=e.message||"Cannot open local storage.";}
}
async function choose(m){clear();const g=generation;job=new AbortController();try{status.textContent="Checking audio…";const p=await planWavParts(db,m.id,{signal:job.signal});if(closed||g!==generation)return;selected=m;parts=p;select.replaceChildren();p.forEach((_,i)=>{const o=document.createElement("option");o.value=String(i);o.textContent="Part "+(i+1)+" of "+p.length;select.append(o);});$("library-parts").hidden=p.length===1;panel.hidden=false;await build(0,g,job.signal);}catch(e){if(g===generation&&!closed)status.textContent=e.message;}}
async function build(i,g,signal){preview.clear();play.disabled=true;const m=selected,p=parts[i];if(!m||!p)return;const w=await buildOriginalWav(db,m.id,{...p,signal});if(g!==generation||closed)return;preview.load(w.blob,wavFilename(m.title,m.id,parts.length>1?i+1:undefined));play.disabled=false;status.textContent="Original WAV ready. Download all parts if there is more than one.";}
$("library-prepare").addEventListener("click",async()=>{if(!selected)return;job?.abort();job=new AbortController();const g=++generation;try{await build(Number(select.value),g,job.signal);}catch(e){if(g===generation)status.textContent=e.message;}});
select.addEventListener("change",()=>{generation++;job?.abort();preview.clear();play.disabled=true;});
play.addEventListener("click",async()=>{if(!audio.paused){audio.pause();audio.currentTime=0;return;}try{await audio.play();}catch{status.textContent="Playback unavailable. Download the WAV.";}});
audio.addEventListener("playing",()=>{play.textContent="Stop Playback";});audio.addEventListener("pause",()=>{play.textContent="Play Recording";});audio.addEventListener("ended",()=>{play.textContent="Play Recording";});
download.addEventListener("click",()=>{status.textContent="Download requested. Verify the saved file."});
window.addEventListener("pagehide",()=>{closed=true;clear();db?.close();db=null;});window.addEventListener("pageshow",e=>{if(e.persisted){closed=false;void load();}});void load();
