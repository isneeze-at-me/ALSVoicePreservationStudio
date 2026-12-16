import {WAV_CHECKS,runWavDiagnostics} from "./wav-diagnostics.js";
import {createWavPreview} from "./wav-export.js";
const $=id=>document.getElementById(id),run=$("run-wav-tests"),summary=$("wav-test-summary"),audio=$("wav-audio"),download=$("wav-download"),play=$("wav-play"),confirm=$("wav-confirm-download"),panel=$("wav-manual");
const preview=createWavPreview(audio,download),rows=new Map();let active=null,ready=false,requested=false;
for(const [key,label] of WAV_CHECKS){
 const row=document.createElement("li");row.className="diagnostic-row";
 const name=document.createElement("strong");name.textContent=label;
 const state=document.createElement("span");state.className="diagnostic-state";state.textContent="Not tested";
 const detail=document.createElement("p");detail.className="diagnostic-detail";row.append(name,state,detail);$("wav-test-results").append(row);rows.set(key,{state,detail});
}
const labels={running:"Testing",pass:"Pass",fail:"Fail",skip:"Not run",manual:"Your check"};
function report(key,state,detail){const r=rows.get(key);r.state.textContent=labels[state];r.state.dataset.state=state;r.detail.textContent=detail;}
function clear(){ready=false;requested=false;preview.clear();panel.hidden=true;confirm.disabled=true;play.textContent="Play Test Audio";}
run.addEventListener("click",async()=>{
 if(active)return;const job=new AbortController();active=job;clear();run.setAttribute("aria-disabled","true");run.textContent="Running tests…";
 for(const r of rows.values()){r.state.textContent="Not tested";delete r.state.dataset.state;r.detail.textContent="";}
 summary.textContent="Testing WAV export locally.";
 try{
  const result=await runWavDiagnostics(report,{signal:job.signal});
  if(!result||job.signal.aborted){summary.textContent="WAV checks incomplete. Review results.";return;}
  preview.load(result.blob,result.filename);ready=true;panel.hidden=false;
  report("playback","manual","Play the two-second test tone.");report("download","manual","Download and open the WAV file, then confirm.");
  summary.textContent="Automatic WAV checks passed. Complete playback and download below.";
 }catch{summary.textContent="WAV diagnostics could not finish.";}
 finally{active=null;run.setAttribute("aria-disabled","false");run.textContent="Run All Tests";}
});
play.addEventListener("click",async()=>{if(!ready)return;if(!audio.paused){audio.pause();audio.currentTime=0;return;}try{await audio.play();}catch{report("playback","fail","Browser could not play the WAV.");}});
audio.addEventListener("playing",()=>{if(ready)play.textContent="Stop Test Audio";});
audio.addEventListener("pause",()=>{play.textContent="Play Test Audio";});
audio.addEventListener("ended",()=>{if(ready){report("playback","pass","Browser played the complete WAV.");play.textContent="Play Test Audio";}});
audio.addEventListener("error",()=>{if(ready)report("playback","fail","WAV playback failed.");});
download.addEventListener("click",()=>{if(ready){requested=true;confirm.disabled=false;report("download","manual","Open the saved WAV file and confirm it plays.");}});
confirm.addEventListener("click",()=>{if(ready&&requested)report("download","pass","User confirmed downloaded WAV opens and plays.");});
window.addEventListener("pagehide",()=>{active?.abort();clear();});
