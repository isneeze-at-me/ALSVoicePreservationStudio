import {buildOriginalWav,planWavParts,WAV_MAX_DATA} from "./wav-export.js?v=clean-wav-name-1";
import {playbackEnvelope,decodedPlaybackEnvelope} from "./playback-meter.js?v=2";
const check=signal=>{if(signal?.aborted)throw Error("Playback preparation cancelled.");};
/** Read the latest committed derivative, not an older MP3 on disk or a
 * pending processing result. Only prepare the original when no current
 * processed recording is available. */
export async function libraryPlaybackPlan(store,record,{signal}={}){
 check(signal);
 const processed=await store.getProcessedAudio(record.id);
 check(signal);
 if(processed?.blob instanceof Blob&&processed.blob.size>0&&processed.frames>0&&processed.sampleRate>0){
  const seconds=processed.frames/processed.sampleRate;
  return {kind:"processed",seconds,parts:[{processed,seconds}]};
 }
 const ranges=record.bytes<=WAV_MAX_DATA?[{startChunk:0,endChunk:record.chunkCount,bytes:record.bytes}]:await planWavParts(store,record.id,{signal});
 check(signal);
 const parts=ranges.map(part=>({...part,seconds:part.bytes/(2*record.sampleRate)}));
 return {kind:"original",seconds:parts.reduce((total,part)=>total+part.seconds,0),parts};
}
export async function loadLibraryPlaybackPart(store,record,part,{signal,decode=decodedPlaybackEnvelope}={}){
 check(signal);
 if(part.processed){
  const {blob,levels}=part.processed;
  let envelope=levels||null;
  if(!envelope){try{envelope=await decode(blob,{signal});}catch{/* lack of a meter must not prevent MP3 playback */}}
  check(signal);return {blob,envelope};
 }
 const wav=await buildOriginalWav(store,record.id,{...part,signal});
 const envelope=await playbackEnvelope(wav,{signal});
 check(signal);return {blob:wav.blob,envelope};
}
