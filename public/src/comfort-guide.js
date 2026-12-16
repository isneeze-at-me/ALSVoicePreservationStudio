import {calibrateGain,clearGain,saveGain} from "./voice-gain.js";
import {noisePower,buildProfile} from "./noise-reduction.js";
import {clearNoiseProfile,saveNoiseProfile} from "./noise-preference.js";
import {frameStats,summarize,advice,dbfs,ambientResult,AMBIENT_LIMIT,TEST_SECONDS,AMBIENT_SECONDS,VOICE_SECONDS,VOICE_LOW,VOICE_HIGH,VOICE_CLIP,voiceResult} from "./audio-quality.js?v=ambient-35";
import {stopStream,permissionMessage} from "./microphone-selection.js";
const $=id=>document.getElementById(id);
const ambient=Boolean($("quality-graph"));
const durationSeconds=ambient?AMBIENT_SECONDS:VOICE_SECONDS;
const doneButton=$("quality-done");
const status=$("quality-status"), startButton=$("quality-start"), stopButton=$("quality-stop"), repeat=$("quality-repeat");
let active=null, candidateProfile=null;
const noiseToggle=$("noise-reduction-toggle");
function forgetProfile(){candidateProfile=null;try{clearNoiseProfile(sessionStorage);}catch{}if(noiseToggle){noiseToggle.checked=false;noiseToggle.disabled=true;}}
if(noiseToggle)noiseToggle.addEventListener("change",()=>{
  let saved=false;
  try{if(noiseToggle.checked)saved=saveNoiseProfile(sessionStorage,candidateProfile);else saved=clearNoiseProfile(sessionStorage);}catch{}
  if(!saved){noiseToggle.checked=false;$("noise-profile-status").textContent="Could not update the local preference. Noise reduction is not confirmed; repeat the ambient test.";return;}
  $("noise-profile-status").textContent=noiseToggle.checked?"On — gentle profile saved for this browser tab. It will be used only for optional enhanced copies when recording is implemented.":"Off — saved profile removed.";
});
// Align the entire test panel at the viewport top rather than scrolling to the
// Cancel button at its bottom. Immediate scrolling also respects reduced motion.
function showPanel(panel,focusTarget){
  focusTarget.focus({preventScroll:true});
  panel.scrollIntoView({block:"start",inline:"nearest",behavior:"instant"});
}
function selectedId(){try{return sessionStorage.getItem("alsvoice-selected-mic-v1");}catch{return null;}}
function cleanup(job){
  clearInterval(job.timer);clearTimeout(job.limit);clearTimeout(job.setupLimit);
  stopStream(job.stream);
  try{job.source?.disconnect();}catch{}
  try{job.analyser?.disconnect();}catch{}
  if(job.context&&job.context.state!=="closed")void job.context.close().catch(()=>{});
  job.samples?.fill(0);
}
// SVG uses fixed geometry and numeric values only. Equivalent results and table are accessible.
function graph(result){
  const svg=$("quality-graph"), ns="http://www.w3.org/2000/svg";
  const node=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;return el;};
  const x=i=>62+i*55, y=v=>24+(0-Math.max(-90,Math.min(0,v)))*2.5;
  const children=[];
  for(const v of [0,-20,-40,-60,-80,-90]){
    children.push(node("line",{x1:62,x2:610,y1:y(v),y2:y(v),class:"graph-grid"}));
    children.push(node("text",{x:52,y:y(v)+5,"text-anchor":"end"},v));
  }
  children.push(node("line",{x1:62,x2:610,y1:y(AMBIENT_LIMIT),y2:y(AMBIENT_LIMIT),class:"graph-limit"}));
  children.push(node("text",{x:605,y:y(AMBIENT_LIMIT)-9,"text-anchor":"end",class:"graph-limit-label"},"Maximum allowed: "+AMBIENT_LIMIT+" dBFS"));
  children.push(node("polyline",{points:result.levels.map((v,i)=>x(i+.5)+","+y(v)).join(" "),class:"graph-trace"}));
  result.levels.forEach((v,i)=>children.push(node("circle",{cx:x(i+.5),cy:y(v),r:3,class:"graph-dot"})));
  for(let i=0;i<=10;i+=2)children.push(node("text",{x:Math.min(x(i),610),y:270,"text-anchor":"middle"},i+"s"));
  children.push(node("text",{x:12,y:16},"dBFS"));
  svg.replaceChildren(...children);
  $("quality-table-body").replaceChildren(...result.levels.map((v,i)=>{const tr=document.createElement("tr"),a=document.createElement("th"),b=document.createElement("td");a.scope="row";a.textContent=String(i+1);b.textContent=v.toFixed(1);tr.append(a,b);return tr;}));
}
function voiceGraph(result){
 const svg=$("voice-graph"),ns="http://www.w3.org/2000/svg";
 const node=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;return el;};
 const n=result.levels.length,x=i=>62+i*548/n,y=v=>24+(-Math.max(-90,Math.min(0,v)))*2.5;
 const children=[node("rect",{x:62,y:y(VOICE_HIGH),width:548,height:y(VOICE_LOW)-y(VOICE_HIGH),class:"voice-target-band"})];
 for(const v of [0,-20,-40,-60,-80,-90]){
  children.push(node("line",{x1:62,x2:610,y1:y(v),y2:y(v),class:"graph-grid"}),node("text",{x:52,y:y(v)+5,"text-anchor":"end"},v));
 }
 children.push(node("line",{x1:62,x2:610,y1:y(VOICE_CLIP),y2:y(VOICE_CLIP),class:"graph-limit"}),node("text",{x:605,y:14,"text-anchor":"end",class:"graph-limit-label"},"Near clipping: -1 dBFS"));
 children.push(node("text",{x:605,y:y(VOICE_LOW)-5,"text-anchor":"end"},"Suggested peak range: -24 to -6"));
 let path="",previous=false;
 result.levels.forEach((v,i)=>{if(v===null){previous=false;return;}path+=(previous?" L":" M")+x(i+.5)+" "+y(v);previous=true;children.push(node("circle",{cx:x(i+.5),cy:y(v),r:3,class:"graph-dot"}));});
 children.push(node("path",{d:path,class:"graph-trace"}));
 const step=Math.max(1,Math.ceil(n/5));for(let i=0;i<n;i+=step)children.push(node("text",{x:x(i),y:270,"text-anchor":"middle"},i+"s"));
 children.push(node("text",{x:610,y:270,"text-anchor":"end"},n+"s"),node("text",{x:12,y:16},"dBFS"));
 svg.replaceChildren(...children);
 $("voice-table-body").replaceChildren(...result.levels.map((v,i)=>{const tr=document.createElement("tr"),a=document.createElement("th"),b=document.createElement("td");a.scope="row";a.textContent=String(i+1);b.textContent=v===null?"Not measured":v.toFixed(1);tr.append(a,b);return tr;}));
}
function finish(job,message,complete=false){
  if(active!==job)return;
  const focused=document.activeElement;
  active=null;cleanup(job);
  $("quality-active").hidden=true;
  const result=complete?(ambient?ambientResult(job.points):voiceResult(job.points)):null;
  const calibration=!ambient&&result?calibrateGain(job.points):null;
  if(ambient&&result&&!result.uncertain&&job.deviceId){
    candidateProfile=buildProfile(job.spectra,result.start,result.end,job.sampleRate,job.deviceId);
  }
  for(const entry of job.spectra)entry.power.fill(0);
  job.spectra.length=0;job.frames.length=0;job.points.length=0;
  if(!result){
    $("quality-instructions").hidden=false;startButton.textContent="Record";
    status.textContent=message||"Not enough measurements. Please repeat the test.";
    if(document.visibilityState!=="hidden"&&(focused===stopButton||focused===doneButton||focused===document.body))startButton.focus();
    return;
  }
  $("quality-result").hidden=false;
  if(ambient){
    graph(result);
    noiseToggle.disabled=!candidateProfile;
    $("noise-profile-status").textContent=candidateProfile?"Off — a local noise profile is ready. Enable only if you want gentle enhancement.":"Off — a reliable identifiable microphone profile is not available. You can continue without enhancement.";
    $("quality-verdict").textContent=result.pass?"Good results — Ambient noise test passed.":result.uncertain?"Unable to confirm microphone signal.":"Ambient noise test did not pass.";
    $("quality-summary").textContent="Evaluated the quietest continuous 10 seconds ("+result.start.toFixed(1)+"–"+result.end.toFixed(1)+" seconds of the 15-second test). Maximum measured level: "+result.max.toFixed(1)+" dBFS. Maximum allowed: "+AMBIENT_LIMIT+" dBFS.";
    $("quality-feedback").textContent=result.pass?"Your quietest continuous 10 seconds stayed within the target. Continue to the microphone level test.":result.uncertain?"The input may be muted or suppressed. Check your microphone and repeat the test.":"Reduce avoidable background noise and try again. Never turn off necessary medical equipment.";
    $("quality-next").hidden=!result.pass;
    $("quality-override").hidden=result.pass;
    $("quality-details").textContent="The graph shows only the selected continuous 10 seconds, with time measured from the beginning of that interval. The interval with the lowest maximum measured level is selected; ties use average linear signal energy. Brief sounds between samples may be missed.";
    repeat.classList.toggle("primary",!result.pass);
  }else{
    voiceGraph(result);
    let saved=false;
    if(calibration.status==="good")try{saved=saveGain(sessionStorage,job.deviceId,job.sampleRate,calibration);}catch{}
    $("voice-gain-result").textContent=calibration.status==="good"?(saved?"Automatic recording gain calibrated: ":"Calculated recording gain (not saved; microphone identity or storage unavailable): ")+(calibration.gainDb>=0?"+":"")+calibration.gainDb.toFixed(1)+" dB. Estimated upper voice peak after gain: "+calibration.adjusted.toFixed(1)+" dBFS.":"Automatic gain could not establish a suitable level.";
    $("voice-gain-status").textContent="";
    const messages={
      overload:["Possible clipping or overload.","The original microphone signal is near clipping. Software cannot undo input overload. Ask someone to lower the device input gain, or move the microphone farther away if gain cannot be reduced. Repeat the ambient test after changing input gain or placement."],
      uncertain:["Not enough clear signal to assess the level.","Check that the microphone is working, then repeat with a few comfortable words if you wish."],
      quiet:["The captured signal is quiet.","Automatic recording gain reached its useful limit or would leave too little headroom. If possible, ask someone to raise device input gain; move the microphone closer only if needed. Repeat the ambient test after changes. Do not speak louder or strain."],
      high:["The signal has limited headroom.","Automatic gain could not leave sufficient headroom. Ask someone to reduce device input gain, or move the microphone farther away if needed."],
      good:["Good results — microphone level looks suitable.","Automatic fixed recording gain can bring the measured signal into range. Keep the same microphone placement."]
    };
    const [verdict,tip]=messages[calibration.status];
    $("quality-verdict").textContent=verdict;
    $("quality-summary").textContent="Maximum sampled peak: "+result.peak.toFixed(1)+" dBFS."+(result.typical===null?"":" Upper typical non-silent peak: "+result.typical.toFixed(1)+" dBFS.");
    $("quality-tips").replaceChildren(...[tip,"You can continue regardless of the result. Your natural voice is what matters."].map(t=>{const li=document.createElement("li");li.textContent=t;return li;}));
    $("quality-details").textContent="Sampled peak target: -24 to -6 dBFS; near-clipping warning at -1 dBFS. Near-full-scale samples observed: "+(result.clipped?"yes":"no")+". The graph shows raw input peaks; the gain estimate is digital, not operating-system input volume. The typical peak excludes very low-level frames, not verified silence or background noise.";
    repeat.classList.toggle("primary",calibration.status!=="good"||!saved);
  }
  status.textContent=$("quality-verdict").textContent+" "+$("quality-summary").textContent;
  if(document.visibilityState!=="hidden"&&(focused===stopButton||focused===doneButton||focused===document.body))showPanel($("quality-result"),$("quality-result-title"));
}
async function start(){
  if(active||document.visibilityState==="hidden")return;
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio||!navigator.mediaDevices?.getUserMedia||!window.isSecureContext){status.textContent="Sound checks are unavailable in this browser. Return to Step 1 or skip this test.";return;}
  if(ambient)forgetProfile();
  try{clearGain(sessionStorage);}catch{}
  const job={frames:[],points:[],spectra:[],stream:null,context:null};
  active=job;
  $("quality-result").hidden=true;$("quality-instructions").hidden=true;$("quality-active").hidden=false;
  $("quality-countdown").textContent="Waiting for microphone";$("quality-meter").value=-90;
  $("quality-live").textContent="Waiting for microphone access.";status.textContent="Allow microphone access if asked. Cancel at any time.";
  if(doneButton){doneButton.disabled=true;$("voice-gain-status").textContent="Listening for enough natural speech to calibrate.";$("voice-gain-result").textContent="";}
  showPanel($("quality-active"),stopButton);
  job.setupLimit=setTimeout(()=>finish(job,"Microphone setup timed out. Try again."),30000);
  try{
    job.context=new Audio();
    const resumed=job.context.resume().catch(()=>{});
    const id=selectedId(),audio={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
    if(id)audio.deviceId={exact:id};
    const stream=await navigator.mediaDevices.getUserMedia({audio,video:false});
    if(active!==job||document.visibilityState==="hidden"){stopStream(stream);if(active===job)finish(job,"Check interrupted. Try again.");return;}
    job.stream=stream;
    const track=stream.getAudioTracks()[0];
    if(!track||track.readyState!=="live"||track.muted)throw Error("No live input");
    track.addEventListener("ended",()=>finish(job,"Microphone disconnected. Return to Step 1 or try again."));
    track.addEventListener("mute",()=>finish(job,"Microphone became unavailable. Try again."));
    await resumed;
    if(active!==job)return;
    if(job.context.state!=="running")throw Error("Audio context unavailable");
    job.sampleRate=job.context.sampleRate;
    const settings=track.getSettings?.()||{};
    // Unknown routing or active browser processing makes a transferable profile unreliable.
    job.deviceId=typeof settings.deviceId==="string"&&settings.deviceId&&!['default','communications'].includes(settings.deviceId)&&![settings.echoCancellation,settings.noiseSuppression,settings.autoGainControl].some(v=>v===true)?settings.deviceId:null;
    job.source=job.context.createMediaStreamSource(stream);
    job.analyser=job.context.createAnalyser();job.analyser.fftSize=2048;
    job.source.connect(job.analyser);job.samples=new Float32Array(job.analyser.fftSize);
    clearTimeout(job.setupLimit);
    const began=performance.now(), duration=durationSeconds*1000;
    $("quality-countdown").textContent=durationSeconds+" seconds remaining";
    status.textContent=ambient?"Recording background sound levels for 15 seconds. Breathe normally.":"Checking your voice for up to 40 seconds. Speak naturally, and select Finish Test when ready.";
    const tick=()=>{
      if(active!==job)return;
      if(document.visibilityState==="hidden"||track.muted||track.readyState!=="live"||job.context.state!=="running"){finish(job,"Check interrupted. Try again.");return;}
      const elapsed=performance.now()-began;
      if(elapsed>=duration){finish(job,null,true);return;}
      job.analyser.getFloatTimeDomainData(job.samples);
      const frame=frameStats(job.samples);
      if(ambient&&job.deviceId&&job.spectra.length<durationSeconds*24+20)job.spectra.push({time:elapsed/1000,power:noisePower(job.samples)});
      job.samples.fill(0);
      const level=dbfs(frame.rms);
      if(job.frames.length<durationSeconds*24+20){job.frames.push(frame);job.points.push({time:elapsed/1000,level,peak:dbfs(frame.peak),clipped:frame.clipped>0});}
      const meterLevel=ambient?level:dbfs(frame.peak);
      $("quality-meter").value=Math.max(-90,Math.min(0,meterLevel));
      if(doneButton&&job.points.length>=10)doneButton.disabled=false;
      if(!ambient&&job.points.length%20===0){const g=calibrateGain(job.points);$("voice-gain-status").textContent=g.status==="good"?"Calculated recording gain: "+(g.gainDb>=0?"+":"")+g.gainDb.toFixed(1)+" dB — refining as you speak.":g.status==="overload"?"Original signal near clipping — software cannot repair this.": "Listening for a stable level…";}
      const zone=ambient?(level<=AMBIENT_LIMIT?"green":level<=-30?"yellow":"red"):(meterLevel>=VOICE_CLIP?"red":meterLevel<VOICE_LOW||meterLevel>VOICE_HIGH?"yellow":"green");
      $("quality-meter").dataset.zone=zone;
      $("quality-live").textContent=meterLevel.toFixed(1)+" dBFS — "+(ambient?(zone==="green"?"Quiet":zone==="yellow"?"Elevated":"Loud"):(zone==="red"?"Overload risk":zone==="yellow"?(meterLevel<VOICE_LOW?"Quiet signal":"Limited headroom"):"Useful signal"));
      $("quality-countdown").textContent=Math.ceil((duration-elapsed)/1000)+" seconds remaining";
    };
    tick();job.timer=setInterval(tick,50);job.limit=setTimeout(()=>finish(job,null,true),duration);
  }catch(error){if(active===job)finish(job,permissionMessage(error)+" Return to Step 1 for microphone permissions, or skip this check.");}
}
if(doneButton)doneButton.addEventListener("click",()=>{if(active&&!doneButton.disabled)finish(active,null,true);});
startButton.addEventListener("click",()=>void start());
repeat.addEventListener("click",()=>void start());
stopButton.addEventListener("click",()=>{if(active)finish(active,"Test cancelled. No result saved.");});
window.addEventListener("pagehide",()=>{if(active)finish(active,"Test stopped.");candidateProfile=null;});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&active)finish(active,"Test paused when you left the page. Try again.");});
