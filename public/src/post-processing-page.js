import {completeFilterSave} from "./filter-save-state.js?v=1";
import {assessVoiceFilters} from "./voice-filter-assessment.js?v=1";
import {assessNoiseReduction} from "./noise-assessment.js?v=1";
import {startAcapelaSync} from "./acapela-auto.js?v=save-all-1";
import {renderStatusRow} from "./recording-status.js?v=auto-mp3-1";
import {drawDbMeter,meterPeakDb} from "./db-meter.js?v=ambient-next-2";
import {NOISE_REDUCTION_VERSION} from "./noise-reduction.js?v=smooth-noise-4";
import {runInlineAmbientTest} from "./inline-ambient-test.js?v=1";
import {openRecordingStore,newLocalId} from "./recording-storage.js?v=filter-save-state-1";
import {recordingDuration} from "./recovery.js";
import {formatBytes} from "./library-model.js";
import {analyzeRecording} from "./recording-analysis.js?v=spectral-edge-5";
import {OPTIONS,recommendProcessing,explainFilterSelection} from "./processing-options.js?v=voice-filters-1";
import {playbackTime,playbackEnvelope,playbackPeak,decodedPlaybackEnvelope} from "./playback-meter.js?v=reuse-processed-1";
import {buildOriginalWav} from "./wav-export.js";
import {saveProcessedDevice,processedFilename} from "./processed-device.js?v=save-all-1";
import {createFolderSaver,canVerifySave} from "./device-save.js?v=save-all-1";
import {sha256} from "./zip-store.js";
import {encodeProcessedMp3,processingChoices} from "./processed-audio.js?v=preserve-pauses-1";
import {findEdgeTrim,currentEdgeTrim} from "./edge-trim.js?v=5";
import {readOriginalSamples,renderEnhanced,MAX_PREVIEW_BYTES} from "./processing-engine.js?v=voice-filters-1";
import {inspectionAmbientProfile,hasUsableAmbientSample,ambientSilenceReference,saveLatestAmbient} from "./ambient-sample.js?v=spectral-edge-5";
const $=id=>document.getElementById(id),status=$("processing-status"),name=$("processing-title"),saveName=$("processing-save-name");
let db=null,record=null,busy=false,editingName=false,version=0,analysisJob=null,choices={},recommendations={},optionButtons=new Map(),ambientProfile=null,ambientAvailable=false,ambientReason="",ambientTrimDb,ambientReference=null,inspectionResult=null,resetEdgeRecommendation=false,ambientJob=null;
const folderSaver=createFolderSaver(()=>db);
const analysisHeading=$("analysis-heading"),progress=$("analysis-progress"),results=$("analysis-results"),analysisStatus=$("analysis-status");
// Fragment values are browser-local and never included in ordinary HTTP requests.
const fragmentId=new URLSearchParams(location.hash.slice(1)).get("id");
const legacyId=new URLSearchParams(location.search).get("id");
const id=fragmentId||legacyId;
// Preserve older bookmarks; their initial URL may already have reached the host.
if(location.search&&id&&/^[a-f0-9]{32}$/.test(id))try{history.replaceState(null,"",location.pathname+"#id="+id);}catch{}
function render(){ $("processing-name").textContent=record.title;$("processing-details").textContent=recordingDuration(record)+" · "+formatBytes(record.bytes);renderStatusRow($("processing-status-row"),record);name.disabled=busy;name.hidden=!editingName;$("processing-name").hidden=editingName;saveName.textContent=editingName?"Save":"Edit";saveName.setAttribute("aria-label",editingName?"Save recording name":"Edit recording name");saveName.disabled=busy||(!ambientAvailable&&record.deviceCopy?.processing?.state!=="ready");$("processing-record").hidden=false;}
async function load(){lockAmbientControls(false);const v=++version;record=null;resetEdgeRecommendation=false;editingName=false;saveName.disabled=true;$("processing-record").hidden=true;if(!id||!/^[a-f0-9]{32}$/.test(id)){status.textContent="Choose a recording in My Recordings.";return;}try{const connection=await openRecordingStore();if(v!==version){connection.close();return;}db=connection;await folderSaver.load();const m=await db.get(id);if(v!==version)return;if(!m||!["completed","interrupted"].includes(m.status) ){status.textContent="Recording unavailable. Return to My Recordings.";return;}const copies=await db.getRecordingStatuses([m.id]);if(v!==version)return;record={...m,deviceCopy:copies[m.id]};name.value=m.title;ambientAvailable=false;ambientProfile=null;ambientTrimDb=undefined;ambientReference=null;ambientReason="Unable to verify the saved ambient recording.";try{const sample=await db.getAmbientSample();setAmbientReadiness(sample,m);}catch{}if(v!==version)return;render();status.textContent="Recording ready for review.";if(await restoreProcessedOnLoad(v)||v!==version)return;void analyzeOnLoad();}catch(e){if(v===version)status.textContent=e.message||"Recording unavailable.";}}
saveName.addEventListener("click",async()=>{if(busy||!record||!db)return;if(!editingName){editingName=true;name.value=record.title;render();name.focus();name.select();return;}const title=name.value.trim();if(!title){status.textContent="Enter a recording name.";return;}const v=version;busy=true;render();try{const updated=await db.updateRecording(record.id,{title});if(v!==version)return;record={...updated,deviceCopy:record.deviceCopy};name.value=record.title;editingName=false;status.textContent="Recording renamed.";}catch(e){if(v===version)status.textContent=e.message||"Name not saved.";}finally{if(v===version){busy=false;render();}}});
name.addEventListener("keydown",event=>{if(!editingName||busy)return;if(event.key==="Enter"){event.preventDefault();saveName.click();}else if(event.key==="Escape"){event.preventDefault();editingName=false;name.value=record.title;render();saveName.focus();}});
window.addEventListener("pagehide",()=>{version++;ambientJob?.abort();ambientJob=null;ambientAvailable=false;$("processing-ambient-test").hidden=true;$("processing-ambient-required").hidden=true;editingName=false;clearPreview();analysisJob?.abort();analysisJob=null;progress.hidden=true;results.hidden=true;choices={};recommendations={};inspectionResult=null;analysisHeading.textContent="Inspecting Audio File";analysisStatus.textContent="";analysisStatus.hidden=true;db?.close();db=null;record=null;busy=false;});window.addEventListener("pageshow",e=>{if(e.persisted)void load();});

const levelText=n=>n===null?"Not enough data":n.toFixed(1)+" dBFS";
function showAnalysis(a,{reuse=false}={}){
 clearPreview();inspectionResult=a||null;
 const savedChoices=record.deviceCopy?.processing?.choices;
 recommendations=a?recommendProcessing(a):Object.fromEntries(OPTIONS.map(o=>[o.key,{on:Boolean(savedChoices?.[o.key]),reason:"Saved processing selection."}]));
 if(a&&!a.noiseAssessment)recommendations.noise={on:false,reason:ambientProfile?"Use Repeat Ambient Test to check whether this filter would help.":"Run the ambient sound test to check for background noise."};
 choices=savedChoices?processingChoices(savedChoices):Object.fromEntries(OPTIONS.map(o=>[o.key,recommendations[o.key].on]));
 if(savedChoices&&(!Object.hasOwn(savedChoices,"edgeTrim")||resetEdgeRecommendation))choices.edgeTrim=recommendations.edgeTrim.on;
 resetEdgeRecommendation=false;
 if(!reuse&&!ambientProfile)choices.noise=false;renderOptions();
 const technical=results.querySelector(".analysis-technical");technical.hidden=!a;
 if(!a){results.hidden=false;return;}
 $("analysis-peak").textContent=levelText(a.peakDb);$("analysis-rms").textContent=levelText(a.rmsDb);$("analysis-typical").textContent=levelText(a.typicalPeakDb);$("analysis-noise").textContent=levelText(a.quietRmsDb);$("analysis-quiet").textContent=a.quietPercent.toFixed(1)+"%";$("analysis-clipped").textContent=a.clippedSamples.toLocaleString()+" ("+a.clippedPercent.toFixed(3)+"%)";$("analysis-end").textContent=playbackTime(a.seconds);
 const svg=$("analysis-wave");svg.replaceChildren();
 const ns="http://www.w3.org/2000/svg",center=document.createElementNS(ns,"line");for(const [key,value] of Object.entries({x1:0,x2:600,y1:55,y2:55,class:"analysis-wave-center"}))center.setAttribute(key,value);svg.append(center);
 a.wave.forEach((peak,i)=>{const line=document.createElementNS(ns,"line"),x=(i+.5)*600/a.wave.length,y=Math.max(.4,peak*50);for(const [key,value] of Object.entries({x1:x,x2:x,y1:55-y,y2:55+y,class:"analysis-wave-peak"}))line.setAttribute(key,value);svg.append(line);});
 results.hidden=false;
}
// Current derivatives remain read-only on entry. Older crops must be
// recalculated once, preserving the saved processing choices.
async function restoreProcessedOnLoad(v,{refreshNoise=true}={}){
 if(record?.deviceCopy?.processing?.state!=="ready")return false;
 const store=db,recordId=record.id;
 const artifact=await store.getProcessedAudio(recordId);if(v!==version)return true;
 if(!artifact||!Object.hasOwn(artifact.choices||{},"edgeTrim")||!currentEdgeTrim(artifact.inspection?.edgeTrim,record.frames,record.sampleRate)){
  const old=artifact?.inspection?.edgeTrim;
  // A failed old detector recommended Off with full-length bounds. Give
  // those recordings the corrected initial recommendation once; preserve
  // manual Off when the old inspection actually found a crop.
  if(old&&old.startFrame===0&&old.endFrame===record.frames&&!artifact.choices?.edgeTrim)resetEdgeRecommendation=true;
  return false;
 }
 let savedToDevice=false;
 try{const prior=await store.getProcessedDevice(recordId);savedToDevice=Boolean(prior&&(prior.token===artifact.token||(!prior.token&&prior.sha256===await sha256(artifact.blob))));}catch{}
 if(v!==version)return true;
 const {blob,inspection,levels,...meta}=artifact;record={...record,deviceCopy:{...record.deviceCopy,processing:meta}};renderStatusRow($("processing-status-row"),record);
 showAnalysis(inspection,{reuse:true});showNoiseMeasurement(inspection?.noiseReduction);enhancedWav=artifact;enhancedLevels=artifact.levels||null;updatePreviewButtons();
 analysisHeading.textContent="Audio File Inspection Completed";progress.hidden=true;analysisStatus.hidden=true;
 renderStatus.textContent=savedToDevice?"Processed MP3 previously saved to your device (192 kbps).":"Processed MP3 ready (192 kbps).";
 if(!savedToDevice)offerMp3Save(artifact,artifact.token);
 // Restore internal pauses if an older derivative shortened them.
 // Reuse the saved inspection and edge crop without changing the WAV.
 if(refreshNoise&&(artifact.choices.silence===true||(artifact.choices.noise&&inspection.noiseReductionVersion!==NOISE_REDUCTION_VERSION))){
  if(!artifact.choices.noise||ambientAvailable)void generateProcessed();
  else renderStatus.textContent="Repeat Ambient Test to update processing. Existing MP3 retained.";
 }
 return true;
}
async function analyzeOnLoad(){
 if(analysisJob)analysisJob.abort();
 if(!record||!db)return;
 if(!ambientAvailable){showAmbientRequired();return;}
 if(!record.frames){results.hidden=true;progress.hidden=true;analysisHeading.textContent="Audio File Analysis Unavailable";analysisStatus.hidden=false;analysisStatus.textContent="This recording contains no audio to analyze.";return;}
 clearPreview();const v=version,controller=new AbortController();analysisJob=controller;results.hidden=true;progress.hidden=false;progress.value=0;analysisHeading.textContent="Inspecting Audio File";analysisStatus.textContent="";analysisStatus.hidden=true;
 try{const a=await analyzeRecording(db,record.id,{signal:controller.signal,ambientDb:ambientTrimDb,ambientReference,onProgress:p=>{if(v===version)progress.value=Math.round(p*100);}});if(v!==version||controller.signal.aborted)return;setAmbientReadiness(await db.getAmbientSample(),record);if(v!==version||controller.signal.aborted)return;if(!ambientAvailable){render();showAmbientRequired();return;}a.edgeTrim=await db.lockEdgeTrim(record.id,a.edgeTrim);if(v!==version||controller.signal.aborted)return;
  if(record.bytes<=MAX_PREVIEW_BYTES){const source=await readOriginalSamples(db,record.id,{signal:controller.signal});a.noiseAssessment=await assessNoiseReduction(source.samples,source.sampleRate,a,ambientProfile,{signal:controller.signal});a.voiceAssessment=await assessVoiceFilters(source.samples,source.sampleRate,a,ambientReference,{signal:controller.signal});}if(v!==version||controller.signal.aborted)return;showAnalysis(a);analysisHeading.textContent="Audio File Inspection Completed";void generateProcessed();}
 catch(e){if(v===version){analysisHeading.textContent="Audio File Analysis Unavailable";analysisStatus.hidden=false;analysisStatus.textContent=controller.signal.aborted?"Analysis cancelled.":e.message||"Analysis failed.";}}
 finally{if(v===version&&analysisJob===controller){analysisJob=null;progress.hidden=true;}}
}

function renderOptions(){
 const root=$("processing-options");
 if(!optionButtons.size){
  for(const option of OPTIONS){
   const row=document.createElement("div"),label=document.createElement("div"),heading=document.createElement("strong"),reason=document.createElement("p"),toggle=document.createElement("button");
   row.className="processing-option";heading.textContent=option.label;reason.className="muted";reason.id="processing-reason-"+option.key;
   label.append(heading,reason);toggle.type="button";toggle.className="processing-toggle";toggle.setAttribute("aria-label",option.label);toggle.setAttribute("aria-describedby",reason.id);
   toggle.addEventListener("click",()=>{if(ambientJob)return;if(!ambientProfile&&((option.key==="noise"&&!choices.noise)||(option.key!=="noise"&&choices.noise))){$("processing-noise-selection").hidden=false;renderStatus.textContent="Run the ambient test or turn off noise reduction before changing processing.";return;}choices[option.key]=!choices[option.key];updateOptions();void generateProcessed();});
   row.append(label,toggle);root.append(row);optionButtons.set(option.key,{toggle,reason});
  }
 }
 updateOptions();
}
function showNoiseMeasurement(measurement){
 const entry=optionButtons.get("noise");
 if(!entry||!choices.noise||!measurement)return;
 const value=measurement.audibleNoiseDb??measurement.edgeNoiseDb;
 if(Number.isFinite(value)&&value>=3)entry.reason.textContent+=" The background sound was reduced in the processed version.";
}
function updateOptions(){
 const summary=explainFilterSelection(inspectionResult,recommendations,choices);$("analysis-verdict").textContent=summary.heading;$("analysis-advice").textContent=summary.text;
 for(const option of OPTIONS){const entry=optionButtons.get(option.key),rec=recommendations[option.key];entry.toggle.textContent=choices[option.key]?"On":"Off";entry.toggle.setAttribute("aria-pressed",String(choices[option.key]));entry.reason.textContent=option.description+" "+(rec.on?"Recommended: ":"Default off: ")+rec.reason+(choices[option.key]!==rec.on?" (Manually changed.)":"");}
  $("processing-noise-selection").hidden=false;
 $("processing-ambient-status").textContent=ambientProfile?"Using the latest matching ambient test sample.":"No compatible ambient sample is saved. Older recordings without microphone identification cannot be matched safely.";
 $("processing-selection").textContent=Object.values(choices).filter(Boolean).length+" processing options selected. Original audio unchanged.";
}

const original=$("processing-original"),enhanced=$("processing-enhanced"),renderStatus=$("processing-render-status"),saveMp3=$("processing-save-mp3"),audio=$("processing-audio"),previewStatus=$("processing-preview-status"),playRow=$("processing-play-row"),meter=[...$("processing-meter").children];
drawDbMeter(meter,-90);
let deviceSaveUrl=null,deviceSaveToken=null,deviceSaveBusy=false;
let renderJob=null,playJob=null,playVersion=0,playTimer=null,activePreview=null,playing=false,started=false,previewUrl=null,originalWav=null,enhancedWav=null,originalLevels=null,enhancedLevels=null;
function updatePreviewButtons(){original.textContent=activePreview==="original"&&playing?"Stop Playback":"Original Playback";enhanced.textContent=activePreview==="enhanced"&&playing?"Stop Playback":"Processed MP3 Playback";original.disabled=!!ambientJob;enhanced.disabled=!!ambientJob||!enhancedWav;$("processing-repeat-ambient").disabled=!!ambientJob||!!renderJob;}
function stopPreview(){playVersion++;playJob?.abort();playJob=null;playing=false;started=false;clearInterval(playTimer);playTimer=null;audio.pause();audio.removeAttribute("src");audio.load();if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;activePreview=null;playRow.hidden=true;updatePreviewButtons();}
function hideMp3Save(){saveMp3.hidden=true;saveMp3.removeAttribute("href");saveMp3.removeAttribute("download");deviceSaveToken=null;if(deviceSaveUrl)URL.revokeObjectURL(deviceSaveUrl);deviceSaveUrl=null;}
function offerMp3Save(artifact,token){hideMp3Save();deviceSaveToken=token;deviceSaveUrl=URL.createObjectURL(artifact.blob);saveMp3.href=deviceSaveUrl;saveMp3.download=processedFilename(record.title);saveMp3.hidden=false;}
function invalidateEnhanced(){hideMp3Save();renderJob?.abort();renderJob=null;if(activePreview==="enhanced")stopPreview();enhancedWav=enhancedLevels=null;updatePreviewButtons();}
function clearPreview(){hideMp3Save();stopPreview();renderJob?.abort();renderJob=null;originalWav=originalLevels=enhancedWav=enhancedLevels=null;previewStatus.textContent="";renderStatus.textContent="";updatePreviewButtons();}
function tickPreview(){if(!playing||!activePreview)return;const w=activePreview==="original"?originalWav:enhancedWav,e=activePreview==="original"?originalLevels:enhancedLevels;if(!w)return;const peak=playbackPeak(e,audio.currentTime),level=meterPeakDb(peak);drawDbMeter(meter,level);$("processing-time").textContent=playbackTime(audio.currentTime)+" / "+playbackTime(w.frames/w.sampleRate);}
async function playPreview(kind){
 if(!record||!db||results.hidden||ambientJob)return;
 if(activePreview===kind&&playing){stopPreview();return;}
 if(activePreview===kind&&previewUrl){playing=true;updatePreviewButtons();try{await audio.play();}catch{stopPreview();previewStatus.textContent="Playback could not start.";}return;}
 stopPreview();activePreview=kind;playing=true;updatePreviewButtons();const v=playVersion,controller=new AbortController();playJob=controller;
 try{
  if(kind==="original"&&!originalWav){previewStatus.textContent="Preparing original playback…";const w=await buildOriginalWav(db,record.id,{signal:controller.signal});const levels=await playbackEnvelope(w,{signal:controller.signal});if(v!==playVersion)return;originalWav=w;originalLevels=levels;}
  if(kind==="enhanced"&&enhancedWav&&!enhancedLevels){try{const levels=await decodedPlaybackEnvelope(enhancedWav.blob,{signal:controller.signal});if(v!==playVersion)return;enhancedLevels=levels;}catch{}}
  if(v!==playVersion)return;const w=kind==="original"?originalWav:enhancedWav;if(!w)throw Error("Processing is not complete yet.");
  previewUrl=URL.createObjectURL(w.blob);audio.src=previewUrl;playRow.hidden=false;tickPreview();
  try{await audio.play();}catch{if(v===playVersion){playing=false;updatePreviewButtons();previewStatus.textContent="Audio ready. Select playback again.";}return;}
 }catch(e){if(v===playVersion){stopPreview();previewStatus.textContent=e.message;}}
}
original.addEventListener("click",()=>void playPreview("original"));enhanced.addEventListener("click",()=>void playPreview("enhanced"));
audio.addEventListener("playing",()=>{if(activePreview&&playing){started=true;clearInterval(playTimer);playTimer=setInterval(tickPreview,50);tickPreview();previewStatus.textContent=activePreview==="original"?"Playing original audio.":"Playing enhanced audio.";}});
audio.addEventListener("timeupdate",tickPreview);audio.addEventListener("ended",stopPreview);audio.addEventListener("pause",()=>{if(started&&playing&&audio.paused&&!audio.ended)stopPreview();});audio.addEventListener("error",()=>{if(activePreview&&previewUrl){stopPreview();previewStatus.textContent="Playback failed.";}});
async function generateProcessed(){
 if(!record||!db||results.hidden||ambientJob||!Object.keys(choices).length||choices.noise&&!ambientProfile)return;
 invalidateEnhanced();const inspection=inspectionResult,selection=processingChoices(choices),controller=new AbortController(),v=version,token=newLocalId(),store=db,sourceRecord=record;
 renderJob=controller;updatePreviewButtons();
 const current=()=>v===version&&renderJob===controller&&!controller.signal.aborted;
 const setProcessing=meta=>{record={...record,deviceCopy:{...record.deviceCopy,processing:meta}};renderStatusRow($("processing-status-row"),record);};
 setProcessing({state:"pending",choices:selection,token});renderStatus.textContent="Processing audio…";
 try{
  await store.beginProcessing(sourceRecord.id,token,selection);if(!current())return;
  if(sourceRecord.bytes>MAX_PREVIEW_BYTES)throw Error("This recording exceeds the current processing memory limit. Your original audio is retained.");
  const latest=selection.noise?inspectionAmbientProfile(await store.getAmbientSample(),sourceRecord):null;
  if(selection.noise&&!latest)throw Error("The latest ambient sample no longer matches this recording. Repeat the ambient test.");
  const source=await readOriginalSamples(store,sourceRecord.id,{signal:controller.signal});
  if(inspection&&!inspection.voiceAssessment){inspection.voiceAssessment=await assessVoiceFilters(source.samples,source.sampleRate,inspection,ambientReference,{signal:controller.signal});if(!current())return;recommendations=recommendProcessing(inspection);updateOptions();}
  // Resolve the durable source-frame crop once, before applying any DSP.
   let crop=await store.lockEdgeTrim(sourceRecord.id,inspection?.edgeTrim);if(!current())return;
   if(!crop){crop=await store.lockEdgeTrim(sourceRecord.id,findEdgeTrim(source.samples,source.sampleRate,ambientTrimDb,ambientReference));if(!current())return;}
   const w=await renderEnhanced(source.samples,source.sampleRate,selection,{ambientProfile:latest,edgeTrim:crop,voiceAssessment:inspection?.voiceAssessment,signal:controller.signal,onStage:s=>{if(current())renderStatus.textContent=s;}});
  const levels=await playbackEnvelope(w,{signal:controller.signal});
  const artifact=await encodeProcessedMp3(w,{signal:controller.signal,onProgress:p=>{if(current())renderStatus.textContent="Creating 192 kbps MP3… "+Math.round(p*100)+"%";}});
  if(!current())return;
  const payload={...artifact,inspection:inspection?{...inspection,edgeTrim:crop,noiseReductionVersion:NOISE_REDUCTION_VERSION,noiseReduction:w.noiseReduction}:null,levels};
  let meta;
  try{meta=await store.commitProcessed(sourceRecord.id,token,{...payload,pcmWav:{blob:w.blob,frames:w.frames,sampleRate:w.sampleRate}});}
  catch(e){
   // If the extra lossless cache exceeds storage, keep the normal MP3
   // processing workflow intact. Acapela can decode the committed MP3.
   if(e?.name!=="QuotaExceededError"||!current())throw e;
   meta=await store.commitProcessed(sourceRecord.id,token,payload);
  }
  if(!current())return;
  if(!meta)throw Error("Processing selections changed in another tab. Reopen this recording.");
  // Play the actual MP3. The meter follows the processed PCM envelope.
  enhancedWav=artifact;enhancedLevels=levels;showNoiseMeasurement(w.noiseReduction);setProcessing(meta);renderStatus.textContent="Processed MP3 ready (192 kbps).";
  // Automatically create the first device MP3 in the remembered folder,
  // then replace only the previously verified file. Never invoke a picker
  // from asynchronous inspection or overwrite an unrelated MP3.
  const updateDevice=async()=>{
   if(!current())return;
   const prior=await store.getProcessedDevice(sourceRecord.id);
   const rememberedFolder=prior?null:await store.getSaveFolder();
   const latest=await store.getProcessedAudio(sourceRecord.id);if(!current()||latest?.token!==token)return;
   const file=await saveProcessedDevice({artifact:latest,prior,automatic:true,rememberedFolder,filename:processedFilename(sourceRecord.title)});
   if(file){await store.recordProcessedDevice(sourceRecord.id,{...file,token:latest.token});if(!current())return;
    try{const complete=await completeFilterSave(store,sourceRecord.id,token,{signal:controller.signal,onStatus:message=>{if(current()&&message)renderStatus.textContent=message;}});if(!complete&&current()){renderStatus.textContent="Processed MP3 saved. Select Save in My Recordings to finish saving the other files.";return;}}
    catch(e){if(current()){renderStatus.textContent="Processed MP3 saved. ZIP packages still need updating in My Recordings.";return;}}
    if(current())renderStatus.textContent="Processed MP3 saved to your device (192 kbps).";}
   else throw Error("Device save unavailable.");
  };
  try{if(navigator.locks)await navigator.locks.request("alsvoice-processed-device-"+sourceRecord.id,updateDevice);else await updateDevice();}
  catch(e){if(current()){renderStatus.textContent="Processed MP3 ready. "+(e.message||"Select Save MP3 to save it to your device.");offerMp3Save(artifact,token);}}
 }catch(e){
  if(current()){
   try{await store.failProcessing(sourceRecord.id,token);}catch{}
   if(current()){setProcessing({state:"failed",choices:selection,token});renderStatus.textContent=e.message||"Processing failed. Your original audio is unchanged.";}
  }
 }finally{if(renderJob===controller){renderJob=null;updatePreviewButtons();}}
}

saveMp3.addEventListener("click",async event=>{
 if(!record||!db||!deviceSaveToken||deviceSaveBusy){event.preventDefault();return;}
 if(!canVerifySave(folderSaver)){renderStatus.textContent="Save requested. Verify the MP3 on your device.";return;}
 event.preventDefault();const store=db,recordId=record.id,token=deviceSaveToken,v=version;deviceSaveBusy=true;saveMp3.setAttribute("aria-disabled","true");
 const stillCurrent=()=>v===version&&deviceSaveToken===token;
 try{
  const save=async()=>{
   const latest=await store.getProcessedAudio(recordId);if(!stillCurrent()||latest?.token!==token)throw Error("Processing changed. Wait for the new MP3.");
   const prior=await store.getProcessedDevice(recordId);if(!stillCurrent())return;
   const file=await saveProcessedDevice({folderSaver,artifact:latest,prior,filename:processedFilename(record.title)});
   if(file){await store.recordProcessedDevice(recordId,{...file,token:latest.token});if(stillCurrent()){let warning=false;try{warning=!await completeFilterSave(store,recordId,token,{onStatus:message=>{if(stillCurrent()&&message)renderStatus.textContent=message;}});}catch{warning=true;}if(stillCurrent()){hideMp3Save();renderStatus.textContent=warning?"Processed MP3 saved. Select Save in My Recordings to finish saving the other files.":"Processed MP3 saved to your device (192 kbps).";}}}
   else if(stillCurrent())renderStatus.textContent="Save cancelled. The processed MP3 is kept in this browser.";
  };
  if(navigator.locks)await navigator.locks.request("alsvoice-processed-device-"+recordId,save);else await save();
 }catch(e){if(stillCurrent())renderStatus.textContent=e.message||"MP3 could not be saved.";}
 finally{deviceSaveBusy=false;saveMp3.removeAttribute("aria-disabled");}
});

const ambientPanel=$("processing-ambient-test"),ambientRequired=$("processing-ambient-required");
function setAmbientReadiness(sample,m){
 ambientProfile=inspectionAmbientProfile(sample,m);
 ambientAvailable=Boolean(ambientProfile);
 ambientReference=ambientSilenceReference(sample,m);
 ambientTrimDb=ambientAvailable&&Number.isFinite(sample.result?.max)&&!sample.result?.uncertain?sample.result.max:undefined;
 const sameMic=m.microphoneId?"":" using the same microphone";
 $("processing-start-ambient").textContent="Start Ambient Sound Test"+sameMic;$("processing-repeat-ambient").textContent="Repeat Ambient Test"+sameMic;
 ambientReason=ambientAvailable?"":!hasUsableAmbientSample(sample)?"No usable ambient recording is saved.":!m.microphoneId?"An ambient recording is saved, but this older recording has no microphone identification. Confirm the same microphone by running the test here.":sample.profile.deviceId!==m.microphoneId?"An ambient recording is saved, but it was made with a different microphone.":"An ambient recording is saved, but its sample rate differs from this recording.";
}
function showAmbientRequired(){
 clearPreview();results.hidden=true;progress.hidden=true;analysisHeading.textContent="Audio File Inspection Incomplete";analysisStatus.hidden=true;$("processing-ambient-reason").textContent=ambientReason;ambientRequired.hidden=false;ambientPanel.hidden=true;
}
const ambientLive=$("processing-ambient-live"),ambientError=$("processing-ambient-error"),ambientAnnouncement=$("processing-ambient-announcement"),ambientTime=$("processing-ambient-time"),ambientDbLabel=$("processing-ambient-db"),ambientSegments=[...$("processing-ambient-meter").children];
const startAmbient=$("processing-start-ambient"),repeatAmbient=$("processing-repeat-ambient");
function lockAmbientControls(testing){
 startAmbient.disabled=testing;
 for(const entry of optionButtons.values())entry.toggle.disabled=testing;
 updatePreviewButtons();
}
async function openAmbientTest(event){
 if(!record||!db||ambientJob||renderJob)return;
 const clicked=event.currentTarget,v=version,controller=new AbortController(),sourceRecord=record;
 ambientJob=controller;
 // Place the same compact meter immediately beneath whichever button
 // started the test, without hiding the existing analysis or switching pages.
 clicked.after(ambientPanel);ambientPanel.hidden=false;ambientError.hidden=true;ambientError.textContent="";
 ambientAnnouncement.textContent="Ambient test started. Keep quiet and breathe normally.";
 ambientTime.textContent="15s";ambientDbLabel.textContent="— dB";drawDbMeter(ambientSegments,-60,"ambient");
 ambientLive.hidden=false;stopPreview();lockAmbientControls(true);
 const current=()=>v===version&&ambientJob===controller&&!controller.signal.aborted;
 let succeeded=false,refreshNoiseAudio=false,checkedExisting=false;
 try{
  const candidate=await runInlineAmbientTest(sourceRecord,{signal:controller.signal,onTick:({seconds,level})=>{
   if(!current())return;ambientTime.textContent=seconds+"s";ambientDbLabel.textContent=Math.round(level)+" dB";drawDbMeter(ambientSegments,level,"ambient");
  },onCaptureEnd:()=>{if(current())ambientLive.hidden=true;}});
  if(!current())return;
  ambientLive.hidden=true;
  const saved=await saveLatestAmbient(candidate.audio,candidate.profile,candidate.capturedAt,{result:candidate.result,confirmedRecordingId:candidate.confirmedRecordingId});
  if(!current())return;
  if(!saved)throw Error("A newer ambient sample is already saved. Repeat the test.");
  window.dispatchEvent(new Event("recording-readiness-change"));
  const sample=await db.getAmbientSample();if(!current())return;
  setAmbientReadiness(sample,record);
  if(!ambientAvailable)throw Error(ambientReason+" Repeat the test.");
  // While the ambient controls are still locked, check the existing file.
  // When the user's selection differs from the old recommendation, keep
  // their manual choice. Otherwise follow the new recommendation.
  if(!results.hidden&&inspectionResult&&record.bytes<=MAX_PREVIEW_BYTES){
   const oldRecommendations=recommendations,oldChoices={...choices};
   const source=await readOriginalSamples(db,record.id,{signal:controller.signal});
   const assessment=await assessNoiseReduction(source.samples,source.sampleRate,inspectionResult,ambientProfile,{signal:controller.signal});
   const voiceAssessment=await assessVoiceFilters(source.samples,source.sampleRate,inspectionResult,ambientReference,{signal:controller.signal});
   if(!current())return;
   inspectionResult.noiseAssessment=assessment;inspectionResult.voiceAssessment=voiceAssessment;
   recommendations=recommendProcessing(inspectionResult);
   for(const option of OPTIONS)if(Boolean(oldChoices[option.key])===Boolean(oldRecommendations[option.key]?.on))choices[option.key]=recommendations[option.key].on;
   refreshNoiseAudio=choices.noise||OPTIONS.some(option=>oldChoices[option.key]!==choices[option.key]);checkedExisting=true;
   // An existing active volume filter may need its new tested threshold even
   // when its On/Off choice remains the same.
   refreshNoiseAudio||=choices.compression||choices.normalize;
   if(!refreshNoiseAudio&&record.deviceCopy?.processing?.state==="ready")await db.recordNoiseAssessment(record.id,record.deviceCopy.processing.token,assessment,voiceAssessment);
   if(!current())return;
  }
  succeeded=true;ambientAnnouncement.textContent="Ambient test passed.";
 }catch(error){
  if(v===version&&ambientJob===controller){ambientError.textContent=error.message||"Ambient test failed. Try again.";ambientError.hidden=false;ambientAnnouncement.textContent="";}
 }finally{
  if(v===version&&ambientJob===controller){
   ambientJob=null;ambientLive.hidden=true;lockAmbientControls(false);
   if(succeeded){
    ambientPanel.hidden=true;ambientRequired.hidden=true;render();
    if(!results.hidden){updateOptions();if(checkedExisting?refreshNoiseAudio:choices.noise)void generateProcessed();}
    else if(await restoreProcessedOnLoad(v,{refreshNoise:false})){if(v===version&&choices.noise)void generateProcessed();}
    else if(v===version)void analyzeOnLoad();
   }
  }
 }
}
startAmbient.addEventListener("click",openAmbientTest);
repeatAmbient.addEventListener("click",openAmbientTest);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")ambientJob?.abort();});
// Reuse completed processing on navigation; inspect only unprocessed or missing derivatives.
startAcapelaSync({getStore:()=>db,status:$("acapela-status"),canRun:()=>!!db&&!busy});
void load();
