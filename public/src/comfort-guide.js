import {frameStats,summarize,advice,dbfs} from "./audio-quality.js";
import {stopStream,permissionMessage} from "./microphone-selection.js";
// Explicit, bounded analysis only. No recorder, audio playback, network, or stored samples.
const $=id=>document.getElementById(id);
const status=$("quality-status"), noiseButton=$("noise-start"), speechButton=$("speech-start"), stopButton=$("quality-stop");
let active=null, noise=null, voice=null;
const selectionKey="alsvoice-selected-mic-v1";
function selectedId(){try{return sessionStorage.getItem(selectionKey);}catch{return null;}}
function display(){
  const tips=advice(noise,voice);
  $("quality-advice").hidden=!tips.length;
  $("quality-tips").replaceChildren(...tips.map(t=>{const li=document.createElement("li");li.textContent=t;return li;}));
  const parts=[];
  if(noise) parts.push("Background median: "+Math.round(noise.median)+" dBFS.");
  if(voice) parts.push("Speaking upper level: "+Math.round(voice.upper)+" dBFS. Sample peak: "+Math.round(voice.peak)+" dBFS. Digital clipping observed: "+(voice.clipped?"yes":"no")+".");
  if(noise&&voice) parts.push("Estimated level difference: "+Math.round(voice.upper-noise.median)+" dB (not a calibrated signal-to-noise ratio).");
  $("quality-details").textContent=parts.join(" ")||"Results will appear after a check.";
}
function cleanup(job){
  clearInterval(job.timer); clearTimeout(job.limit);
  stopStream(job.stream);
  try{job.source?.disconnect();}catch{}
  try{job.analyser?.disconnect();}catch{}
  if(job.context && job.context.state!=="closed") void job.context.close().catch(()=>{});
  job.samples?.fill(0);
}
function finish(job,message,keep=false,focus=false){
  if(active!==job)return;
  const summary=keep&&job.frames.length>=8?summarize(job.frames):null;
  active=null; cleanup(job); job.frames.length=0;
  $("quality-active").hidden=true;
  noiseButton.removeAttribute("aria-disabled"); speechButton.removeAttribute("aria-disabled");
  const button=job.kind==="noise"?noiseButton:speechButton;
  if(summary){
    if(job.kind==="noise"){noise=summary;$("noise-result").textContent="Background check complete. "+(summary.median<=-85?"Very low or muted signal.":summary.median>-40?"Relatively strong background signal.":"Relatively low background signal.");}
    else{voice=summary;$("speech-result").textContent="Voice check complete. "+(summary.clipped||summary.peak>=-1?"Possible clipping or overload.":summary.peak<-30?"Quiet signal.":"Measured peaks have headroom.");}
    button.textContent=job.kind==="noise"?"Repeat noise check":"Repeat voice check";
  }
  display();
  status.textContent=summary?((job.kind==="noise"?$("noise-result"):$("speech-result")).textContent+" Review suggestions or continue."):(message||(keep?"Not enough sound measurements. Try again or continue.":"Check stopped."));
  if(focus&&document.visibilityState!=="hidden")button.focus();
}
async function start(kind){
  if(active||document.visibilityState==="hidden")return;
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio||!navigator.mediaDevices?.getUserMedia||!window.isSecureContext){status.textContent="Audio analysis is not supported in this browser. You can continue or try another browser.";return;}
  const job={kind,frames:[],stream:null,context:null,timer:null,limit:null};
  active=job;
  noiseButton.setAttribute("aria-disabled","true");speechButton.setAttribute("aria-disabled","true");
  $("quality-active").hidden=false;$("quality-meter").value=-90;$("quality-live").textContent="Waiting for microphone access.";
  status.textContent="Allow microphone access if asked. Select Stop check at any time.";
  try{
    // Create/resume audio context within the user gesture for mobile Safari.
    job.context=new Audio();
    const resumed=job.context.resume().catch(()=>{});
    const id=selectedId();
    const audio={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
    if(id)audio.deviceId={exact:id};
    const stream=await navigator.mediaDevices.getUserMedia({audio,video:false});
    if(active!==job||document.visibilityState==="hidden"){stopStream(stream);if(active===job)finish(job,"Check interrupted. Try again.");return;}
    job.stream=stream;
    const track=stream.getAudioTracks()[0];
    if(!track||track.readyState!=="live")throw Error("No live input");
    track.addEventListener("ended",()=>finish(job,"Microphone disconnected. Return to Step 1 or try again."));
    track.addEventListener("mute",()=>finish(job,"Microphone became unavailable. Try again."));
    await resumed;
    if(active!==job)return;
    if(job.context.state!=="running")throw Error("Audio context unavailable");
    job.source=job.context.createMediaStreamSource(stream);
    job.analyser=job.context.createAnalyser();
    job.analyser.fftSize=2048;
    job.source.connect(job.analyser); // No connection to speakers; no feedback.
    job.samples=new Float32Array(job.analyser.fftSize);
    const duration=kind==="noise"?5000:10000;
    status.textContent=kind==="noise"?"Checking background noise. Stay comfortable and breathe normally.":"Checking your voice. Speak naturally when ready.";
    const settings=track.getSettings?.()||{};
    const processing=["echoCancellation","noiseSuppression","autoGainControl"].filter(k=>settings[k]===true);
    $("quality-live").textContent=processing.length?"Browser audio processing is active.":"Listening locally.";
    job.timer=setInterval(()=>{
      if(active!==job)return;
      if(document.visibilityState==="hidden"||track.muted||track.readyState!=="live"){finish(job,"Check interrupted. Try again.");return;}
      job.analyser.getFloatTimeDomainData(job.samples);
      const frame=frameStats(job.samples);job.samples.fill(0);
      if(job.frames.length<240)job.frames.push(frame);
      $("quality-meter").value=Math.max(-90,Math.min(0,dbfs(frame.rms)));
      $("quality-live").textContent="Current level: "+Math.round(dbfs(frame.rms))+" dBFS.";
    },50);
    job.limit=setTimeout(()=>finish(job,null,true,document.activeElement===stopButton),duration);
  }catch(error){if(active===job)finish(job,permissionMessage(error)+" Return to Step 1 for permission or microphone settings, or continue without checking.",false,document.activeElement===stopButton);}
}
noiseButton.addEventListener("click",()=>void start("noise"));
speechButton.addEventListener("click",()=>void start("voice"));
stopButton.addEventListener("click",()=>{if(active)finish(active,"Check stopped.",true,true);});
window.addEventListener("pagehide",()=>{if(active)finish(active,"Check stopped.");});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&active)finish(active,"Check paused when you left the page. Try again.");});
