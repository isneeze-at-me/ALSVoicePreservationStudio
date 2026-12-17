import {openRecordingStore} from "./recording-storage.js?v=library-1";
import {recordingDuration} from "./recovery.js";
import {formatBytes} from "./library-model.js";
import {analyzeRecording,analysisAdvice} from "./recording-analysis.js?v=2";
import {OPTIONS,recommendProcessing} from "./processing-options.js?v=1";
import {playbackTime} from "./playback-meter.js?v=2";
const $=id=>document.getElementById(id),status=$("processing-status"),approve=$("processing-approve"),name=$("processing-title"),saveName=$("processing-save-name");
let db=null,record=null,busy=false,version=0,analysisJob=null,choices={},recommendations={},optionButtons=new Map();
const run=$("analysis-run"),progress=$("analysis-progress"),results=$("analysis-results"),analysisStatus=$("analysis-status");
const id=new URLSearchParams(location.search).get("id");
function render(){ $("processing-name").textContent=record.title;$("processing-details").textContent=recordingDuration(record)+" · "+formatBytes(record.bytes);$("processing-approval").textContent=record.approved?"Approved":"Not approved";approve.textContent=record.approved?"Remove Approval":"Approve Recording";approve.setAttribute("aria-pressed",String(record.approved===true));approve.disabled=busy||!record.frames;name.disabled=busy;saveName.disabled=busy;run.disabled=!record.frames;$("processing-record").hidden=false;}
async function load(){const v=++version;record=null;approve.disabled=true;saveName.disabled=true;$("processing-record").hidden=true;if(!id||!/^[a-f0-9]{32}$/.test(id)){status.textContent="Choose a recording in My Recordings.";return;}try{const connection=await openRecordingStore();if(v!==version){connection.close();return;}db=connection;const m=await db.get(id);if(v!==version)return;if(!m||!["completed","interrupted"].includes(m.status) ){status.textContent="Recording unavailable. Return to My Recordings.";return;}record=m;name.value=m.title;render();status.textContent="Recording ready for review.";}catch(e){if(v===version)status.textContent=e.message||"Recording unavailable.";}}
approve.addEventListener("click",async()=>{if(busy||!record||!db)return;const v=version;busy=true;render();try{const updated=await db.updateRecording(record.id,{approved:!record.approved});if(v!==version)return;record=updated;status.textContent=record.approved?"Recording approved.":"Approval removed.";}catch(e){if(v===version)status.textContent=e.message;}finally{if(v===version){busy=false;render();}}});
saveName.addEventListener("click",async()=>{if(busy||!record||!db)return;const title=name.value.trim();if(!title){status.textContent="Enter a recording name.";return;}const v=version;busy=true;render();try{const updated=await db.updateRecording(record.id,{title});if(v!==version)return;record=updated;name.value=record.title;status.textContent="Recording renamed.";}catch(e){if(v===version)status.textContent=e.message||"Name not saved.";}finally{if(v===version){busy=false;render();}}});
window.addEventListener("pagehide",()=>{version++;analysisJob?.abort();analysisJob=null;run.textContent="Analyze Recording";progress.hidden=true;results.hidden=true;choices={};recommendations={};analysisStatus.textContent="";db?.close();db=null;record=null;busy=false;});window.addEventListener("pageshow",e=>{if(e.persisted)void load();});void load();

const levelText=n=>n===null?"Not enough data":n.toFixed(1)+" dBFS";
function showAnalysis(a){
 recommendations=recommendProcessing(a);choices=Object.fromEntries(OPTIONS.map(o=>[o.key,recommendations[o.key].on]));renderOptions();
 const advice=analysisAdvice(a);$("analysis-verdict").textContent=advice.label;$("analysis-advice").textContent=advice.detail;
 $("analysis-peak").textContent=levelText(a.peakDb);$("analysis-rms").textContent=levelText(a.rmsDb);$("analysis-typical").textContent=levelText(a.typicalPeakDb);$("analysis-noise").textContent=levelText(a.quietRmsDb);$("analysis-quiet").textContent=a.quietPercent.toFixed(1)+"%";$("analysis-clipped").textContent=a.clippedSamples.toLocaleString()+" ("+a.clippedPercent.toFixed(3)+"%)";$("analysis-end").textContent=playbackTime(a.seconds);
 const svg=$("analysis-wave");svg.replaceChildren();
 const ns="http://www.w3.org/2000/svg",center=document.createElementNS(ns,"line");for(const [key,value] of Object.entries({x1:0,x2:600,y1:55,y2:55,class:"analysis-wave-center"}))center.setAttribute(key,value);svg.append(center);
 a.wave.forEach((peak,i)=>{const line=document.createElementNS(ns,"line"),x=(i+.5)*600/a.wave.length,y=Math.max(.4,peak*50);for(const [key,value] of Object.entries({x1:x,x2:x,y1:55-y,y2:55+y,class:"analysis-wave-peak"}))line.setAttribute(key,value);svg.append(line);});
 results.hidden=false;
}
run.addEventListener("click",async()=>{
 if(analysisJob){analysisJob.abort();return;}
 if(!record||!db||!record.frames)return;
 const v=version,controller=new AbortController();analysisJob=controller;run.textContent="Cancel Analysis";results.hidden=true;progress.hidden=false;progress.value=0;analysisStatus.textContent="Analyzing original audio…";
 try{const a=await analyzeRecording(db,record.id,{signal:controller.signal,onProgress:p=>{if(v===version)progress.value=Math.round(p*100);}});if(v!==version||controller.signal.aborted)return;showAnalysis(a);analysisStatus.textContent="Analysis complete.";}
 catch(e){if(v===version)analysisStatus.textContent=controller.signal.aborted?"Analysis cancelled.":e.message||"Analysis failed.";}
 finally{if(v===version&&analysisJob===controller){analysisJob=null;run.textContent="Analyze Recording";progress.hidden=true;}}
});

function renderOptions(){
 const root=$("processing-options");
 if(!optionButtons.size){
  for(const option of OPTIONS){
   const row=document.createElement("div"),label=document.createElement("div"),heading=document.createElement("strong"),reason=document.createElement("p"),toggle=document.createElement("button");
   row.className="processing-option";heading.textContent=option.label;reason.className="muted";reason.id="processing-reason-"+option.key;
   label.append(heading,reason);toggle.type="button";toggle.className="processing-toggle";toggle.setAttribute("aria-label",option.label);toggle.setAttribute("aria-describedby",reason.id);
   toggle.addEventListener("click",()=>{choices[option.key]=!choices[option.key];updateOptions();});
   row.append(label,toggle);root.append(row);optionButtons.set(option.key,{toggle,reason});
  }
 }
 updateOptions();
}
function updateOptions(){
 for(const option of OPTIONS){const entry=optionButtons.get(option.key),rec=recommendations[option.key];entry.toggle.textContent=choices[option.key]?"On":"Off";entry.toggle.setAttribute("aria-pressed",String(choices[option.key]));entry.reason.textContent=option.description+" "+(rec.on?"Recommended: ":"Default off: ")+rec.reason+(choices[option.key]!==rec.on?" (Manually changed.)":"");}
 $("processing-selection").textContent=Object.values(choices).filter(Boolean).length+" processing options selected. Original audio unchanged.";
}
