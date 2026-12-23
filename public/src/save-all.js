import {assessVoiceFilters} from "./voice-filter-assessment.js?v=1";
import {newLocalId} from "./recording-storage.js?v=save-all-1";
import {analyzeRecording} from "./recording-analysis.js?v=spectral-edge-5";
import {recommendProcessing,OPTIONS} from "./processing-options.js?v=voice-filters-1";
import {assessNoiseReduction} from "./noise-assessment.js?v=1";
import {inspectionAmbientProfile,ambientSilenceReference} from "./ambient-sample.js?v=spectral-edge-5";
import {readOriginalSamples,renderEnhanced,MAX_PREVIEW_BYTES} from "./processing-engine.js?v=voice-filters-1";
import {encodeProcessedMp3,processingChoices} from "./processed-audio.js?v=preserve-pauses-1";
import {NOISE_REDUCTION_VERSION} from "./noise-reduction.js?v=smooth-noise-4";
import {playbackEnvelope} from "./playback-meter.js?v=reuse-processed-1";
import {processedFilename} from "./processed-device.js?v=save-all-1";
import {writeVerifiedFile} from "./device-save.js?v=save-all-1";
import {sha256} from "./zip-store.js";
import {recordingStatus,saveFingerprint} from "./recording-status.js?v=save-all-1";
import {syncAcapelaPackage,syncMessageBankingPackage} from "./acapela-export.js?v=save-all-1";
export async function ensureProcessed(store,m,onStatus=()=>{}){
 const existing=await store.getProcessedAudio(m.id);if(existing)return existing;
 if(m.bytes>MAX_PREVIEW_BYTES)throw Error("Recording exceeds the current processing memory limit. Original WAV retained.");
 onStatus("Inspecting audio and selecting processing options…");
 const ambient=await store.getAmbientSample(),profile=inspectionAmbientProfile(ambient,m),reference=ambientSilenceReference(ambient,m);
 const ambientDb=profile&&Number.isFinite(ambient.result?.max)&&!ambient.result?.uncertain?ambient.result.max:undefined;
 const analysis=await analyzeRecording(store,m.id,{ambientDb,ambientReference:reference});
 analysis.edgeTrim=await store.lockEdgeTrim(m.id,analysis.edgeTrim);
 const source=await readOriginalSamples(store,m.id);
 analysis.noiseAssessment=await assessNoiseReduction(source.samples,source.sampleRate,analysis,profile);
 analysis.voiceAssessment=await assessVoiceFilters(source.samples,source.sampleRate,analysis,reference);
 const recommendations=recommendProcessing(analysis),prior=(await store.getRecordingStatuses([m.id]))[m.id]?.processing;
 const choices=processingChoices(prior?.choices||Object.fromEntries(OPTIONS.map(o=>[o.key,recommendations[o.key].on])));
 if(choices.noise&&!profile)throw Error("Repeat the ambient test before applying the selected noise reduction.");
 const token=newLocalId();await store.beginProcessing(m.id,token,choices);
 try{
  const wav=await renderEnhanced(source.samples,source.sampleRate,choices,{ambientProfile:profile,edgeTrim:analysis.edgeTrim,voiceAssessment:analysis.voiceAssessment,onStage:onStatus});
  const levels=await playbackEnvelope(wav);
  const mp3=await encodeProcessedMp3(wav,{onProgress:p=>onStatus("Creating 192 kbps MP3… "+Math.round(p*100)+"%")});
  const meta=await store.commitProcessed(m.id,token,{...mp3,levels,inspection:{...analysis,noiseReductionVersion:NOISE_REDUCTION_VERSION,noiseReduction:wav.noiseReduction},pcmWav:{blob:wav.blob,frames:wav.frames,sampleRate:wav.sampleRate}});
  if(!meta)throw Error("Processing changed in another tab. Save again.");
  return {...mp3,token};
 }catch(e){await store.failProcessing(m.id,token);throw e;}
}
export async function finishRecordingSave(store,id,onStatus=()=>{}){
 const root=await store.getSaveFolder();
 if(!root||await root.queryPermission({mode:"readwrite"})!=="granted")return "permission";
 const work=async()=>{
  const m=await store.get(id),copy=(await store.getRecordingStatuses([id]))[id];
  if(!recordingStatus(m,copy).saved)return "parts";
  const artifact=await ensureProcessed(store,m,onStatus);
  onStatus("Saving Eleven Labs MP3…");
  const folder=await root.getDirectoryHandle("Eleven_Labs",{create:true}),filename=processedFilename(m.title),handle=await folder.getFileHandle(filename,{create:true});
  await writeVerifiedFile(handle,artifact.blob);
  await store.recordProcessedDevice(id,{filename,folder,handle,sha256:await sha256(artifact.blob),token:artifact.token});
  // The export includes every recording. Inspect remaining recordings
  // automatically, but do not write their original WAVs without a Save.
  for(const other of await store.list())if(other.id!==id&&["completed","interrupted"].includes(other.status)&&other.frames>0)await ensureProcessed(store,other,onStatus);
  const exportWork=async()=>{const a=await syncAcapelaPackage(store,{onStatus});const b=await syncMessageBankingPackage(store,{onStatus});return a==="permission"||b==="permission"?"permission":[a,b].some(s=>["waiting","changed","recording"].includes(s))?"waiting":"saved";};
  const state=globalThis.navigator?.locks?await navigator.locks.request("alsvoice-acapela-export",exportWork):await exportWork();
  if(state!=="permission")await store.recordFullSave(id,saveFingerprint(m, {token:artifact.token}));
  return state;
 };
 return globalThis.navigator?.locks?await navigator.locks.request("alsvoice-full-save-"+id,work):await work();
}
