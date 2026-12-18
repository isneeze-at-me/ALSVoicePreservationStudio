/** Local, bounded, non-destructive preview renderer. No network or database writes.
 * An explicit listener-selected noise-only interval supplies the spectral profile.
 * Never infer a noise-only sample from a quiet voice.
 */
import {findEdgeTrim,validEdgeTrim} from "./edge-trim.js?v=5";
import {FFT_SIZE,noisePower,enhanceMono,validProfile} from "./noise-reduction.js?v=effective-noise-2";
import {wavHeader,validateWavManifest} from "./wav-export.js";
import {pcmSample} from "./pcm-format.js";
export const MAX_PREVIEW_BYTES=16*1024*1024;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const db=x=>20*Math.log10(Math.max(1e-9,x));
const check=signal=>{if(signal?.aborted)throw Error("Preview cancelled.");};
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
export async function readOriginalSamples(store,id,{signal,onProgress=()=>{}}={}){
 check(signal);const m=validateWavManifest(await store.get(id));
 if(m.bytes>MAX_PREVIEW_BYTES)throw Error("This recording is too long for a full enhanced preview on the current engine. Original WAV files can still be saved.");
 const samples=new Float32Array(m.frames);let offset=0;
 for(let seq=0;seq<m.chunkCount;seq++){
  check(signal);const c=await store.readChunk(id,seq);check(signal);
  if(!c||c.recordingId!==id||c.sequence!==seq||!(c.pcm instanceof ArrayBuffer)||!Number.isSafeInteger(c.frames)||c.frames<1||c.pcm.byteLength!==c.frames*2||c.pcm.byteLength>1048576||offset+c.frames>samples.length)throw Error("Invalid original audio chunk.");
  const v=new DataView(c.pcm);for(let i=0;i<c.frames;i++){const x=v.getInt16(i*2,true);samples[offset+i]=x/(x<0?32768:32767);}
  offset+=c.frames;onProgress(offset/m.frames);await yieldUI();
 }
 check(signal);if(offset!==samples.length)throw Error("Original audio length mismatch.");
 return {samples,sampleRate:m.sampleRate};
}
export function profileFromSelection(samples,rate,start,end){
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>samples.length/rate||end-start<.5||end-start>3)throw Error("Choose a 0.5–3 second interval containing only background noise.");
 const first=Math.ceil(start*rate),last=Math.floor(end*rate),frames=[];
 const count=Math.min(64,Math.floor((last-first)/FFT_SIZE));
 if(count<1)throw Error("Noise interval is too short.");
 for(let i=0;i<count;i++){const at=first+Math.floor(i*Math.max(0,last-first-FFT_SIZE)/Math.max(1,count-1));frames.push(noisePower(samples.subarray(at,at+FFT_SIZE)));}
 const power=Array.from({length:FFT_SIZE/2+1},(_,k)=>{const v=frames.map(f=>f[k]).sort((a,b)=>a-b);return v[Math.floor(v.length/2)];});
 if(!power.some(x=>x>0))throw Error("Selected interval is digitally silent; no noise profile can be measured.");
 // This profile is derived from the exact source being rendered, not a
 // hardware identity. A local internal tag binds it to this invocation.
 return {version:1,sampleRate:rate,deviceId:"same-recording",power};
}
export function compressMono(samples,rate){
 const output=new Float32Array(samples.length),attack=Math.exp(-1/(rate*.02)),release=Math.exp(-1/(rate*.18));
 let envelope=0;
 for(let i=0;i<samples.length;i++){
  const a=Math.abs(samples[i]),c=a>envelope?attack:release;envelope=c*envelope+(1-c)*a;
  const reduction=Math.min(6,Math.max(0,db(envelope)+18)/3);
  output[i]=samples[i]*10**(-reduction/20);
 }
 return output;
}
export function shortenSilence(samples,rate){
 const minimum=Math.ceil(5*rate),keep=Math.round(2*rate);let at=0,write=0,removed=0;
 const out=new Float32Array(samples.length);
 while(at<samples.length){
  if(samples[at]!==0){out[write++]=samples[at++];continue;}
  const start=at;while(at<samples.length&&samples[at]===0)at++;
  const count=at-start,n=start>0&&at<samples.length&&count>=minimum?Math.min(count,keep):count;write+=n;removed+=count-n;
 }
 return {samples:out.subarray(0,write),removed};
}
export function normalizeMono(samples,rate){
 const size=Math.max(1,Math.round(rate*.05));let peak=0,energy=0,count=0,clipped=false;
 for(let start=0;start<samples.length;start+=size){
  let sum=0;const end=Math.min(start+size,samples.length);
  for(let i=start;i<end;i++){const a=Math.abs(samples[i]);peak=Math.max(peak,a);clipped||=a>=.999;sum+=a*a;}
  if(db(Math.sqrt(sum/(end-start)))>-45){energy+=sum;count+=end-start;}
 }
 if(!count||!peak)return {samples:new Float32Array(samples),gainDb:0};
 const rms=db(Math.sqrt(energy/count)),gainDb=clamp(Math.min(-20.5-rms,-6-db(peak),clipped?0:18),-24,18);
 const gain=10**(gainDb/20);return {samples:Float32Array.from(samples,x=>x*gain),gainDb};
}
export function encodePreview(samples,rate){
 const pcm=new ArrayBuffer(samples.length*2),v=new DataView(pcm);
 for(let i=0;i<samples.length;i++)v.setInt16(i*2,pcmSample(samples[i]),true);
 return new Blob([wavHeader(rate,pcm.byteLength),pcm],{type:"audio/wav"});
}
export async function renderEnhanced(samples,rate,choices,{noiseStart,noiseEnd,ambientProfile=null,edgeTrim,ambientDb,ambientReference,signal,onStage=()=>{}}={}){
 check(signal);
 const trim=choices.edgeTrim?(validEdgeTrim(edgeTrim,samples.length,rate)?edgeTrim:findEdgeTrim(samples,rate,ambientDb,ambientReference)):null;
 let work=trim?samples.slice(trim.startFrame,trim.endFrame):new Float32Array(samples),removed=samples.length-work.length,gainDb=0;
 if(removed){onStage("Trimming beginning and ending silence…");await yieldUI();check(signal);}
 // Preserve exact-zero evidence by shortening gaps before filtering.
 if(choices.silence){onStage("Shortening digital silence…");await yieldUI();check(signal);const s=shortenSilence(work,rate);work=s.samples;removed+=s.removed;}
 if(choices.noise){
  onStage("Measuring selected background noise…");await yieldUI();check(signal);
  const profile=ambientProfile?{...ambientProfile,deviceId:"same-recording"}:profileFromSelection(samples,rate,noiseStart,noiseEnd);
  if(!validProfile(profile)||profile.sampleRate!==rate)throw Error("Ambient sample is incompatible with this recording.");
  onStage("Reducing background noise…");
  // Process overlapping 2-second blocks, crossfade overlaps; bounded FFT
  // allocations and cooperative cancellation, without resetting at hard cuts.
  const block=Math.max(FFT_SIZE*4,Math.round(rate*2)),overlap=FFT_SIZE*2,hop=block-overlap,out=new Float32Array(work.length),weights=new Float32Array(work.length);
  for(let at=0;at<work.length;at+=hop){
   check(signal);const end=Math.min(work.length,at+block),part=enhanceMono(work.subarray(at,end),{enabled:true,profile,sampleRate:rate,deviceId:"same-recording"});
   for(let i=0;i<part.length;i++){const w=Math.min(1,at===0?1:(i+1)/overlap,end===work.length?1:(part.length-i)/overlap);out[at+i]+=part[i]*w;weights[at+i]+=w;}
   await yieldUI();if(end===work.length)break;
  }
  for(let i=0;i<out.length;i++)out[i]=weights[i]?out[i]/weights[i]:work[i];work=out;
 }
 if(choices.compression){onStage("Evening out volume…");await yieldUI();check(signal);work=compressMono(work,rate);}
 if(choices.normalize){onStage("Adjusting volume…");await yieldUI();check(signal);const n=normalizeMono(work,rate);work=n.samples;gainDb=n.gainDb;}
 check(signal);return {blob:encodePreview(work,rate),frames:work.length,sampleRate:rate,gainDb,removedSeconds:removed/rate};
}

