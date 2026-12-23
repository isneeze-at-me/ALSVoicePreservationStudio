import {drawDbMeter} from "./db-meter.js?v=ambient-green-39";
import {saveLatestAmbient,hasUsableAmbientSample} from "./ambient-sample.js?v=ambient-match-1";
import {readCalibrationTests,ambientLimitFor,saveLatestVoice,testsReady} from "./calibration-tests.js?v=storage-validation-1";
import {boostedPreview} from "./preview-gain.js?v=mic-repair-1";
import {capturePreview} from "./test-playback.js?v=mic-repair-1";
import {calibrateGain,clearGain,saveGain,clearAmbientGain,saveAmbientGain,loadAmbientGain,adjustedVoiceLevels,boostPercent,voiceRangeStatus,voiceFailureAdvice} from "./voice-gain.js?v=storage-validation-1";
import {noisePower,buildProfile} from "./noise-reduction.js?v=mic-repair-1";
import {clearNoiseProfile,saveNoiseProfile} from "./noise-preference.js?v=mic-repair-1";
import {frameStats,summarize,advice,dbfs,ambientResult,AMBIENT_LIMIT,TEST_SECONDS,AMBIENT_SECONDS,VOICE_SECONDS,VOICE_LOW,VOICE_HIGH,VOICE_CLIP,voiceResult,ambientZone,voiceZone} from "./audio-quality.js?v=ambient-green-39";
import {stopStream,permissionMessage} from "./microphone-selection.js?v=mic-repair-1";
const $=id=>document.getElementById(id);
const ambient=Boolean($("quality-graph"));
const embedded=$("processing-ambient-test");
const durationSeconds=ambient?AMBIENT_SECONDS:VOICE_SECONDS;
const doneButton=$("quality-done");
const segments=Array.from($(ambient?"ambient-segments":"voice-segments").children);
function segmentedMeter(level){drawDbMeter(segments,level,ambient?"ambient":"voice");}
const status=$("quality-status"), startButton=$("quality-start"), stopButton=$("quality-stop"), repeat=$("quality-repeat");
let restartRequired=false,ambientSaving=false,ambientSaved=false,voiceSaved=false,previewDiscarded=false;
let ambientCandidate=null;
let active=null, previewJob=null, previewUrl=null, previewTimeout=null, previewGeneration=0, decodingContext=null;
const playButton=$("quality-play"), player=$("quality-audio"), playbackStatus=$("playback-status");
function clearPreview(){
 previewDiscarded=false;ambientCandidate=null;
 $("quality-next").removeAttribute("aria-disabled");
 if(embedded)$("quality-next").disabled=true;
 if(ambient){$("quality-override").disabled=true;$("quality-override").hidden=true;$("quality-override").removeAttribute("aria-disabled");}
 previewGeneration++;ambientSaving=false;ambientSaved=false;voiceSaved=false;
 if(decodingContext){void decodingContext.close().catch(()=>{});decodingContext=null;}
 clearTimeout(previewTimeout);previewTimeout=null;
 const capture=previewJob;previewJob=null;capture?.discard();
 player.pause();player.removeAttribute("src");player.load();
 if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;
 playButton.disabled=true;playButton.textContent="Play Test Recording";playbackStatus.textContent="";
}
function showAmbientFailureAdvice(result){
 const card=$("ambient-failure-card");
 card.hidden=result.pass;
 card.dataset.direction=result.uncertain?"check":"noise";
 $("ambient-failure-title").textContent=result.uncertain?"Check your microphone":"Reduce background noise";
 $("ambient-failure-advice").textContent=result.pass?"":result.uncertain?
 "Check that your microphone is connected and not muted. Then repeat the test.":
 "Listen to the test recording to identify background noise. Turn down the TV or music, pause nearby conversations, and close windows or doors if needed. Keep necessary medical equipment running. Then repeat the test.";
}
function showVoiceFailureAdvice(calibration){
 const advice=$("voice-failure-advice"),message=voiceFailureAdvice(calibration.status);
 advice.textContent=message;advice.hidden=!message;
 $("voice-failure-card").hidden=!message;
 $("voice-failure-card").dataset.direction=calibration.status==="quiet"?"closer":["high","overload"].includes(calibration.status)?"farther":"check";
 const failed=calibration.status!=="good";
 restartRequired=failed;
 $("voice-retest-ambient").hidden=!failed;
 $("quality-next").hidden=failed;
 if(!failed&&!voiceSaved)$("quality-next").setAttribute("aria-disabled","true");
 repeat.hidden=failed;
 if(failed)$("voice-skip").hidden=true;else void refreshVoiceSkip();
 if(failed){
  try{clearAmbientGain(sessionStorage);clearGain(sessionStorage);clearNoiseProfile(sessionStorage);}catch{}
 }
}
async function persistVoiceCalibration(job,calibration,result,generation){
 if(calibration?.status!=="good"){ambientSaving=false;return;}
 ambientSaving=true;
 try{const saved=await saveLatestVoice({deviceId:job.deviceId,sampleRate:job.sampleRate,capturedAt:job.capturedAt,ambientCapturedAt:job.ambientCapturedAt,calibration:{...calibration},result});if(saved)window.dispatchEvent(new Event("recording-readiness-change"));if(previewGeneration===generation){voiceSaved=saved;if(saved)$("quality-next").removeAttribute("aria-disabled");$("voice-save-status").textContent=saved?"Latest voice calibration saved.":"Voice calibration could not be matched to the latest ambient test. Repeat both tests.";}}
 catch{if(previewGeneration===generation)$("voice-save-status").textContent="Voice calibration could not be saved. Repeat the test.";}
 finally{if(previewGeneration===generation){ambientSaving=false;void refreshVoiceSkip();}}
}
// Only an accepted result replaces the last saved ambient recording.
async function commitAmbient(candidate,overridden,generation){
 ambientSaving=true;
 try{
  const result={...candidate.result,overridden};
  const saved=await saveLatestAmbient(candidate.audio,candidate.profile,candidate.capturedAt,{result,confirmedRecordingId:candidate.confirmedRecordingId});
  if(saved)window.dispatchEvent(new Event("recording-readiness-change"));
  if(previewGeneration!==generation)return false;
  ambientSaved=saved;
  $("ambient-save-status").textContent=saved?"":"A newer ambient sample is already saved.";
  if(saved){$("quality-next").removeAttribute("aria-disabled");if(embedded)$("quality-next").disabled=false;}
  return saved;
 }catch{if(previewGeneration===generation)$("ambient-save-status").textContent="Ambient sample could not be saved. Repeat the test.";return false;}
 finally{if(previewGeneration===generation)ambientSaving=false;}
}
function preparePreview(job,calibration,result){
 const capture=job.preview;job.preview=null;
 if(!capture){playbackStatus.textContent="Playback is unavailable in this browser.";if(ambient){ambientSaving=false;$("ambient-save-status").textContent="Ambient audio could not be captured in this browser.";}else void persistVoiceCalibration(job,calibration,result,previewGeneration);return;}
 previewJob=capture;
 if((ambient&&job.savedAmbientProfile)||(!ambient&&calibration?.status==="good"))ambientSaving=true;
 playbackStatus.textContent="Preparing playback…";
 const generation=previewGeneration;
 previewTimeout=setTimeout(()=>capture.discard(),5000);
 void capture.finish().then(async blob=>{
  if(previewGeneration!==generation||previewJob!==capture)return;
  clearTimeout(previewTimeout);previewTimeout=null;
  previewJob=null;
  if(ambient&&blob&&job.savedAmbientProfile){
   ambientCandidate={audio:blob,profile:job.savedAmbientProfile,capturedAt:job.capturedAt,result,confirmedRecordingId:job.confirmedRecordingId};
   if(result.pass)await commitAmbient(ambientCandidate,false,generation);
   else if(previewGeneration===generation){$("ambient-save-status").textContent="";$("quality-override").disabled=false;}
  }
  if(previewGeneration!==generation)return;
  if(ambient)ambientSaving=false;
  if(!blob||document.visibilityState==="hidden"){playbackStatus.textContent="Test audio is unavailable.";if(!ambient&&document.visibilityState!=="hidden")await persistVoiceCalibration(job,calibration,result,generation);else{ambientSaving=false;if(ambient&&!blob)$("ambient-save-status").textContent="Test audio could not be saved.";}return;}
  const current=()=>previewGeneration===generation&&document.visibilityState!=="hidden";
  let context=null;
  try{
   if(!ambient&&calibration&&calibration.gainDb!==0){
    const Audio=window.AudioContext||window.webkitAudioContext;
    context=new Audio();decodingContext=context;
    const adjusted=await boostedPreview(blob,calibration.gainDb,context,current);
    if(!current()||!adjusted)return;
    blob=adjusted.blob;
    if(adjusted.gainDb!==calibration.gainDb){
     calibration.gainDb=adjusted.gainDb;
     if(calibration.typical!==null){
      calibration.adjusted=calibration.typical+calibration.gainDb;
      calibration.status=voiceRangeStatus(calibration);
     }
     voiceGraph(result,calibration);
     try{clearGain(sessionStorage);if(calibration.status==="good")saveGain(sessionStorage,job.deviceId,job.sampleRate,calibration);}catch{}
     const passed=calibration.status==="good";
     $("quality-verdict").textContent=passed?"Pass":"Fail";$("quality-verdict").dataset.result=passed?"pass":"fail";
     showVoiceFailureAdvice(calibration);
     repeat.classList.toggle("primary",!passed);
     status.textContent=$("quality-verdict").textContent+(!ambient&& !$("voice-failure-advice").hidden?" "+$("voice-failure-advice").textContent:"");
    }
    const percent=boostPercent(calibration.gainDb);
    $("voice-volume-boost").textContent=calibration.gainDb>0?"Mic volume boost: "+percent+"%":"";
    $("voice-volume-boost").hidden=calibration.gainDb<=0;
    $("voice-max-boost").hidden=calibration.gainDb<=0;
   }
   if(!current())return;
   if(!ambient)await persistVoiceCalibration(job,calibration,result,generation);
   if(!current())return;
   previewUrl=URL.createObjectURL(blob);player.src=previewUrl;playButton.disabled=false;playbackStatus.textContent="";
  }catch{if(current()){clearPreview();playbackStatus.textContent="Unable to prepare test playback.";}}
  finally{if(previewGeneration===generation)ambientSaving=false;if(context){if(decodingContext===context)decodingContext=null;if(context.state!=="closed")void context.close().catch(()=>{});}}
 });
}
playButton.addEventListener("click",()=>{
 if(!previewUrl)return;
 if(!player.paused){player.pause();player.currentTime=0;return;}
 void player.play().catch(()=>{playbackStatus.textContent="Unable to play the test recording.";});
});
player.addEventListener("play",()=>{playButton.textContent="Stop Playback";});
for(const event of ["pause","ended"])player.addEventListener(event,()=>{playButton.textContent="Play Test Recording";});
player.addEventListener("error",()=>{if(previewUrl){playButton.disabled=true;playbackStatus.textContent="Unable to play the test recording.";}});
function forgetProfile(){try{clearNoiseProfile(sessionStorage);}catch{}}
// Align the entire test panel at the viewport top rather than scrolling to the
// Cancel button at its bottom. Immediate scrolling also respects reduced motion.
function showPanel(panel,focusTarget){
  focusTarget.focus({preventScroll:true});
  panel.scrollIntoView({block:"start",inline:"nearest",behavior:"instant"});
}
function selectedId(){if(embedded)return embedded.dataset.microphoneId||null;try{return sessionStorage.getItem("alsvoice-selected-mic-v1");}catch{return null;}}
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
  const x=i=>62+i*55, y=v=>24+(0-Math.max(-60,Math.min(0,v)))*3.75;
  const children=[];
  for(const v of [0,-10,-20,-30,-40,-50,-60]){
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
}
function voiceGraph(result,calibration){
 result={...result,levels:adjustedVoiceLevels(result.levels,calibration)};
 const svg=$("voice-graph"),ns="http://www.w3.org/2000/svg";
 const node=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;return el;};
 const n=result.levels.length,x=i=>62+i*548/n,y=v=>24+(-Math.max(-60,Math.min(0,v)))*3.75;
 const children=[node("rect",{x:62,y:y(VOICE_HIGH),width:548,height:y(VOICE_LOW)-y(VOICE_HIGH),class:"voice-target-band"})];
 for(const v of [0,-10,-20,-30,-40,-50,-60]){
  children.push(node("line",{x1:62,x2:610,y1:y(v),y2:y(v),class:"graph-grid"}),node("text",{x:52,y:y(v)+5,"text-anchor":"end"},v));
 }
 children.push(node("text",{x:605,y:y(VOICE_LOW)-5,"text-anchor":"end"},"Suggested peak range: -24 to -6"));
 let path="",previous=false;
 result.levels.forEach((v,i)=>{if(v===null){previous=false;return;}path+=(previous?" L":" M")+x(i+.5)+" "+y(v);previous=true;children.push(node("circle",{cx:x(i+.5),cy:y(v),r:3,class:"graph-dot"}));});
 children.push(node("path",{d:path,class:"graph-trace"}));
 const step=Math.max(1,Math.ceil(n/5));for(let i=0;i<n;i+=step)children.push(node("text",{x:x(i),y:270,"text-anchor":"middle"},i+"s"));
 children.push(node("text",{x:610,y:270,"text-anchor":"end"},n+"s"),node("text",{x:12,y:16},"Adjusted dBFS"));
 svg.replaceChildren(...children);
}
function finish(job,message,complete=false){
  if(active!==job)return;
  const focused=document.activeElement;
  active=null;
  const result=complete?(ambient?ambientResult(job.points):voiceResult(job.points)):null;
  const calibration=!ambient&&result?calibrateGain(job.points,job.maxBoost):null;
  job.capturedAt=Date.now();
  if(!ambient)$("voice-save-status").textContent=calibration?.status==="good"?"Saving latest voice test…":"No usable voice calibration saved.";
  if(ambient&&result&&!result.uncertain&&job.deviceId){job.savedAmbientProfile=buildProfile(job.spectra,result.start,result.end,job.sampleRate,job.deviceId);job.capturedAt=Date.now();}
  if(ambient)$("ambient-save-status").textContent=job.savedAmbientProfile?(result.pass?"Saving latest ambient sample…":""):"No usable ambient sample saved.";
  // Stop the encoder before releasing microphone tracks.
  if(result)preparePreview(job,calibration,result);else {job.preview?.discard();job.preview=null;}
  cleanup(job);
  $("quality-active").hidden=true;
  if(ambient&&result&&!result.uncertain&&job.deviceId){
    try{saveAmbientGain(sessionStorage,job.deviceId,job.sampleRate,result);}catch{}
    // Calibration only. Saving a profile never enables enhancement.
    const profile=job.savedAmbientProfile;
    if(profile)try{saveNoiseProfile(sessionStorage,profile);}catch{}
  }
  for(const entry of job.spectra)entry.power.fill(0);
  job.spectra.length=0;job.frames.length=0;job.points.length=0;
  if(!result){
    clearPreview();
    $("quality-instructions").hidden=false;startButton.textContent=embedded?.dataset.legacyRecordingId?"Record using the same microphone":"Record";
    status.textContent=message||"Not enough measurements. Please repeat the test.";
    if(ambient)void refreshAmbientSkip();else void refreshVoiceSkip();
    if(document.visibilityState!=="hidden"&&(focused===stopButton||focused===doneButton||focused===document.body))startButton.focus();
    return;
  }
  $("quality-result").hidden=false;
  if(ambient){
    graph(result);
    showAmbientFailureAdvice(result);
    $("quality-verdict").textContent=result.pass?"Pass":"Fail";
    $("quality-verdict").dataset.result=result.pass?"pass":"fail";
    $("quality-next").hidden=!result.pass;
    $("quality-override").hidden=result.pass||result.uncertain||!job.savedAmbientProfile;
    repeat.classList.toggle("primary",!result.pass);
  }else{
    voiceGraph(result,calibration);
    $("voice-max-boost").textContent="Maximum mic volume boost: "+boostPercent(job.maxBoost)+"%";
    $("voice-max-boost").hidden=true;
    let saved=false;
    if(calibration.status==="good")try{saved=saveGain(sessionStorage,job.deviceId,job.sampleRate,calibration);}catch{}
    $("voice-gain-status").textContent="";
    const passed=calibration.status==="good";
    $("quality-verdict").textContent=passed?"Pass":"Fail";
    $("quality-verdict").dataset.result=passed?"pass":"fail";
    showVoiceFailureAdvice(calibration);
    repeat.classList.toggle("primary",calibration.status!=="good"||!saved);
  }
  const failureAdvice=ambient?$("ambient-failure-card"):$("voice-failure-card");
  status.textContent=$("quality-verdict").textContent+(failureAdvice.hidden?"":" "+$(ambient?"ambient-failure-advice":"voice-failure-advice").textContent);
  status.classList.add("sr-only");
  if(document.visibilityState!=="hidden"&&(focused===stopButton||focused===doneButton||focused===document.body))showPanel($("quality-result"),$("quality-result-title"));
}
async function start(){
  if(active||document.visibilityState==="hidden")return;
  if(!ambient&&restartRequired){location.assign("guide-step-4-ambient.html");return;}
  clearPreview();
  if(!ambient){$("voice-volume-boost").hidden=true;$("voice-volume-boost").textContent="";$("voice-max-boost").textContent="";$("voice-max-boost").hidden=true;}
  status.classList.remove("sr-only");
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio||!navigator.mediaDevices?.getUserMedia||!window.isSecureContext){status.textContent=embedded?"Sound checks are unavailable in this browser. Try a supported browser.":"Sound checks are unavailable in this browser. Return to Step 1 or skip this test.";return;}
  if(ambient){forgetProfile();try{clearAmbientGain(sessionStorage);}catch{}}
  try{clearGain(sessionStorage);}catch{}
  const job={frames:[],points:[],spectra:[],stream:null,context:null,confirmedRecordingId:ambient&&embedded?embedded.dataset.legacyRecordingId||undefined:undefined};
  active=job;
  if(ambient&&$("ambient-skip")){skipCheckVersion++;$("ambient-skip").hidden=true;}
  if(!ambient&&$("voice-skip")){voiceSkipVersion++;$("voice-skip").hidden=true;}
  $("quality-result").hidden=true;$("quality-instructions").hidden=true;$("quality-active").hidden=false;
  $("quality-countdown").textContent="Waiting for microphone";$("quality-meter").value=-60;segmentedMeter(-60);
  $("quality-live").textContent="Waiting for microphone access.";status.textContent="Allow microphone access if asked. Cancel at any time.";
  if(doneButton){doneButton.disabled=true;$("voice-gain-status").textContent="Listening for enough natural speech to calibrate.";}
  try{
    showPanel($("quality-active"),stopButton);
    job.setupLimit=setTimeout(()=>finish(job,"Microphone setup timed out. Try again."),30000);
    job.context=embedded&&Number(embedded.dataset.sampleRate)>=8000?new Audio({sampleRate:Number(embedded.dataset.sampleRate)}):new Audio();
    const resumed=job.context.resume().catch(()=>{});
    const id=selectedId(),audio={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
    if(id&&!["default","communications","alsvoice:system-input"].includes(id))audio.deviceId={exact:id};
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
    if(ambient&&!embedded&&job.deviceId){try{sessionStorage.setItem("alsvoice-selected-mic-v1",job.deviceId);}catch{}}
    job.maxBoost=0;
    if(!ambient)try{const tests=await readCalibrationTests();if(active!==job)return;const a=tests.ambient;job.maxBoost=ambientLimitFor(a,job.deviceId,job.sampleRate);job.ambientCapturedAt=a?.profile?.deviceId===job.deviceId&&a?.profile?.sampleRate===job.sampleRate?a.capturedAt:null;}catch{}
    job.source=job.context.createMediaStreamSource(stream);
    job.analyser=job.context.createAnalyser();job.analyser.fftSize=2048;
    job.source.connect(job.analyser);job.samples=new Float32Array(job.analyser.fftSize);
    clearTimeout(job.setupLimit);
    job.preview=capturePreview(stream);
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
      $("quality-meter").value=Math.max(-60,Math.min(0,meterLevel));
      if(doneButton&&job.points.length>=10)doneButton.disabled=false;
      if(!ambient&&job.points.length%20===0){const g=calibrateGain(job.points,job.maxBoost);$("voice-gain-status").textContent=g.status==="good"?"Checking your microphone level…":g.status==="overload"?"Original signal near clipping — software cannot repair this.": "Listening for a stable level…";}
      segmentedMeter(meterLevel);
      const zone=ambient?ambientZone(level):voiceZone(meterLevel);
      $("quality-meter").dataset.zone=zone;
      $("quality-live").textContent=meterLevel.toFixed(1)+" dBFS — "+(ambient?(zone==="green"?"Quiet":zone==="yellow"?"Elevated":"Loud"):(zone==="red"?(meterLevel>=VOICE_CLIP?"Near clipping":"Too loud"):zone==="yellow"?"Too quiet":"In range"));
      $("quality-countdown").textContent=Math.ceil((duration-elapsed)/1000)+" seconds remaining";
    };
    tick();job.timer=setInterval(tick,50);job.limit=setTimeout(()=>finish(job,null,true),duration);
  }catch(error){if(active===job)finish(job,permissionMessage(error)+(embedded?" Allow microphone access in your browser settings and select Record again.":" Return to Step 1 for microphone permissions, or skip this check."));}
}
if(doneButton)doneButton.addEventListener("click",()=>{if(active&&!doneButton.disabled)finish(active,null,true);});
function beginTest(){void start().catch(error=>{if(active)finish(active,permissionMessage(error));else{status.classList.remove("sr-only");status.textContent=permissionMessage(error);}});}
startButton.addEventListener("click",beginTest);
repeat.addEventListener("click",beginTest);
startButton.disabled=false;repeat.disabled=false;status.textContent="Ready to begin.";
stopButton.addEventListener("click",()=>{if(active)finish(active,"Test cancelled. No result saved.");});
// Navigation cleanup runs synchronously before following a same-tab link,
 // and also handles browser navigation, BFCache, reload and tab hiding.
function leaveTest(message){
 if(active)finish(active,message);
 // A completed accepted ambient result survives tab switches and navigation.
 if(ambient&&(ambientSaved||ambientSaving)&&!$("quality-result").hidden){player.pause();return;}
 clearPreview();
 if(!$("quality-result").hidden){
  previewDiscarded=true;
  $("quality-next").setAttribute("aria-disabled","true");
  if(embedded)$("quality-next").disabled=true;
  if(ambient)$("quality-override").disabled=true;
  repeat.hidden=false;repeat.disabled=false;repeat.classList.add("primary");
  playbackStatus.textContent="";
 }
}
document.addEventListener("click",event=>{
 const link=event.target.closest?.("a[href]");
 if(previewDiscarded&&link?.id==="quality-next"){event.preventDefault();return;}
 if(ambient&&link&&["quality-next","quality-override"].includes(link.id)&&!ambientSaved&&!ambientSaving){event.preventDefault();$("ambient-save-status").textContent="No usable ambient recording was saved. Repeat the test before continuing.";return;}
 if(ambientSaving&&link&&["quality-next","quality-override"].includes(link.id)){event.preventDefault();$(ambient?"ambient-save-status":"voice-save-status").textContent="Saving the test. Please try Next again shortly.";return;}
 if(!ambient&&link?.id==="quality-next"&&!voiceSaved){event.preventDefault();$("voice-save-status").textContent="No voice calibration was saved. Repeat the test before continuing.";return;}
 if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||link.hasAttribute("download")||(link.target&&link.target!=="_self"))return;
 const destination=new URL(link.href,location.href);
 if(destination.origin!==location.origin||destination.pathname!==location.pathname||destination.search!==location.search)leaveTest("Test stopped.");
});
window.addEventListener("pagehide",()=>leaveTest("Test stopped."));
window.addEventListener("pageshow",event=>{if(event.persisted)leaveTest("Test stopped.");});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")leaveTest("Test paused when you left the page. Try again.");});

// Override accepts a saved noisy sample, never a missing or uncertain sample.
if(ambient)$("quality-override").addEventListener("click",async()=>{
 if(ambientSaving||!ambientCandidate||$("quality-override").disabled||$("quality-override").hidden||$("quality-override").getAttribute("aria-disabled")==="true")return;
 if(!await commitAmbient(ambientCandidate,true,previewGeneration))return;
 $("quality-verdict").textContent="Override Results";
 $("quality-verdict").dataset.result="override";
 $("quality-override").setAttribute("aria-disabled","true");
 $("quality-result-title").focus({preventScroll:true});
 $("quality-next").hidden=false;
 status.textContent="Override accepted. Continue when ready.";
});
// The embedded test uses the same capture, permission, graph and save flow as the guide.
// Continue only after IndexedDB has committed the sample. Stop temporary playback.
if(embedded){for(const id of ["quality-next"]){$(id).addEventListener("click",()=>{if(ambientSaving||!ambientSaved||$(id).disabled)return;clearPreview();embedded.dispatchEvent(new Event("ambient-test-complete"));});}embedded.addEventListener("ambient-test-reset",()=>{if(active)finish(active,"Test stopped.");clearPreview();$("quality-result").hidden=true;$("quality-active").hidden=true;$("quality-instructions").hidden=false;status.classList.remove("sr-only");status.textContent="Ready to begin.";});}

// Never expose the skip link until a real, usable ambient sample is found in local storage.
const ambientSkip=$("ambient-skip");
let skipCheckVersion=0;
async function refreshAmbientSkip(){
 if(!ambientSkip)return;
 const v=++skipCheckVersion;
 ambientSkip.hidden=true;
 try{const tests=await readCalibrationTests();const sample=tests.ambient;
  const id=selectedId();
  // Older saved passing tests predate the explicit override flag. Default input
  // aliases must be resolved to the physical microphone rather than compared literally.
  let matches=Boolean(id&&id===sample?.profile?.deviceId);
  if(!matches&&hasUsableAmbientSample(sample)&&(!id||["default","communications","alsvoice:system-input"].includes(id))){
   try{
    const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="audioinput");
    const alias=inputs.find(d=>d.deviceId===(id==="communications"?"communications":"default"))||inputs[0];
    const physical=inputs.find(d=>d.deviceId===sample.profile.deviceId);
    matches=Boolean(alias&&physical&&(alias.deviceId===physical.deviceId||(alias.groupId&&alias.groupId===physical.groupId)));
   }catch{}
  }
  if(v===skipCheckVersion)ambientSkip.hidden=Boolean(active)||ambientSaving||!$("quality-result").hidden||!hasUsableAmbientSample(sample)||!matches||!(sample.result?.pass===true||sample.result?.overridden===true)||Boolean(sample.result?.uncertain);}catch{/* Missing or inaccessible storage: remain hidden. */}
}
if(ambientSkip){
 ambientSkip.addEventListener("click",async event=>{
  event.preventDefault();
  await refreshAmbientSkip();
  if(!ambientSkip.hidden&&!active&&!ambientSaving){leaveTest("Test stopped.");location.assign("guide-step-4-level.html");}
 });
 window.addEventListener("pageshow",()=>void refreshAmbientSkip());
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void refreshAmbientSkip();});
 void refreshAmbientSkip();
}

// A saved voice calibration must belong to the current usable ambient sample.
const voiceSkip=$("voice-skip");
let voiceSkipVersion=0;
async function refreshVoiceSkip(){
 if(!voiceSkip)return;
 const v=++voiceSkipVersion;
 voiceSkip.hidden=true;
 try{
  const tests=await readCalibrationTests();
  const selected=selectedId();
  if(v===voiceSkipVersion)voiceSkip.hidden=restartRequired||Boolean(active)||ambientSaving||!$("quality-result").hidden||!testsReady(tests)||Boolean(selected&&!["default","communications","alsvoice:system-input"].includes(selected)&&selected!==tests.voice.deviceId);
 }catch{/* No valid calibration: keep the link hidden. */}
}
if(voiceSkip){
 voiceSkip.addEventListener("click",async event=>{
  event.preventDefault();
  await refreshVoiceSkip();
  if(!voiceSkip.hidden&&!active&&!ambientSaving){leaveTest("Test stopped.");location.assign("guide-step-5.html");}
 });
 window.addEventListener("pageshow",()=>void refreshVoiceSkip());
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void refreshVoiceSkip();});
 void refreshVoiceSkip();
}

// Restore a previously accepted result for the same explicitly selected microphone.
// Never restore an unaccepted failed test or an unrelated embedded recording.
async function restoreAmbientResult(){
 if(!ambient||embedded||active||ambientSaving||ambientSaved||!$("quality-result").hidden)return;
 const generation=previewGeneration;
 try{
  const {ambient:sample}=await readCalibrationTests();
  if(generation!==previewGeneration||active||!$("quality-result").hidden||!hasUsableAmbientSample(sample))return;
  const id=selectedId(),result=sample.result;
  if(!id||id!==sample.profile.deviceId||!Array.isArray(result?.levels)||result.levels.length!==10||!(result.pass||result.overridden===true)||result.uncertain)return;
  ambientSaved=true;previewDiscarded=false;
  graph(result);showAmbientFailureAdvice(result);
  $("quality-verdict").textContent=result.overridden?"Override Results":"Pass";
  $("quality-verdict").dataset.result=result.overridden?"override":"pass";
  $("quality-override").hidden=true;
  $("quality-next").hidden=false;$("quality-next").removeAttribute("aria-disabled");
  $("quality-instructions").hidden=true;$("quality-result").hidden=false;
  repeat.classList.remove("primary");
  $("ambient-save-status").textContent="";
  previewUrl=URL.createObjectURL(sample.audio);player.src=previewUrl;playButton.disabled=false;
  status.textContent=$("quality-verdict").textContent;status.classList.add("sr-only");
 }catch{/* Keep the record button available if saved data cannot be restored. */}
}
// Show the normal instructions and bottom Next button on return, rather than opening old results automatically.

