/** Peak envelope of original PCM in 50 ms windows, indexed by audio time.
 * No microphone, audio routing changes, extra full-file buffer or AudioContext.
 * Read bounded pieces of the already prepared WAV; meter is source dBFS,
 * not speaker loudness. Partial final windows are retained.
 */
export async function playbackEnvelope(wav,{signal}={}){
 const rate=wav.sampleRate,windowFrames=Math.max(1,Math.round(rate/20));
 const peaks=new Float32Array(Math.ceil(wav.frames/windowFrames));
 const batchFrames=windowFrames*20;
 for(let offset=0;offset<wav.frames;offset+=batchFrames){
  if(signal?.aborted)throw Error("Playback preparation cancelled.");
  const end=Math.min(wav.frames,offset+batchFrames);
  const v=new DataView(await wav.blob.slice(44+offset*2,44+end*2).arrayBuffer());
  if(signal?.aborted)throw Error("Playback preparation cancelled.");
  for(let i=0;i<v.byteLength/2;i++){
   const sample=v.getInt16(i*2,true),peak=Math.abs(sample/(sample<0?32768:32767)),index=Math.floor((offset+i)/windowFrames);
   if(peak>peaks[index])peaks[index]=peak;
  }
 }
 return {peaks,windowFrames,sampleRate:rate};
}
export function playbackPeak(envelope,seconds){
 if(!envelope||!Number.isFinite(seconds)||seconds<0)return 0;
 return envelope.peaks[Math.floor(seconds*envelope.sampleRate/envelope.windowFrames)]||0;
}
export function playbackTime(seconds){
 const n=Math.max(0,Math.floor(Number.isFinite(seconds)?seconds:0));
 const h=Math.floor(n/3600),m=Math.floor(n/60)%60,s=n%60;
 return (h?h+":":"")+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");
}


/** Older processed derivatives have no saved PCM envelope. Decode the
 * existing MP3 only for playback metering; never inspect the original or encode.
 */
export async function decodedPlaybackEnvelope(blob,{signal,Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext}={}){
 if(!Offline||signal?.aborted)return null;
 const context=new Offline(1,1,44100);
 const decoded=await context.decodeAudioData(await blob.arrayBuffer());
 if(signal?.aborted)return null;
 const rate=decoded.sampleRate,windowFrames=Math.max(1,Math.round(rate/20)),peaks=new Float32Array(Math.ceil(decoded.length/windowFrames));
 for(let c=0;c<decoded.numberOfChannels;c++){const samples=decoded.getChannelData(c);for(let i=0;i<samples.length;i++){const k=Math.floor(i/windowFrames);peaks[k]=Math.max(peaks[k],Math.abs(samples[i]));}}
 return {peaks,windowFrames,sampleRate:rate};
}
