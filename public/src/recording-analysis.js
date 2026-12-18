/** Read-only original PCM analysis. Histograms, waveform bins and compact edge-window levels;
 * never assemble the recording in memory. Quiet-window RMS is a proxy, not
 * speech detection or a measured noise floor. All advice is heuristic.
 */
import {createEdgeDetector} from "./edge-trim.js?v=5";
import {dbfs} from "./audio-quality.js";
export const ANALYSIS_WINDOW_MS=50;
export const QUIET_DB=-45;
const BINS=90;
const requireValid=(ok,message)=>{if(!ok)throw Error(message);};
function histQuantile(hist,p){const total=hist.reduce((a,b)=>a+b,0);if(!total)return null;const target=Math.floor((total-1)*p);let count=0;for(let i=0;i<hist.length;i++){count+=hist[i];if(count>target)return i-BINS;}return 0;}
function add(hist,db){hist[Math.max(0,Math.min(BINS,Math.round(db)+BINS))]++;}
export async function analyzeRecording(store,id,{signal,onProgress=()=>{},ambientDb,ambientReference}={}){
 const check=()=>{if(signal?.aborted)throw Error("Analysis cancelled.");};
 check();const m=await store.get(id);check();
 requireValid(m&&["completed","interrupted"].includes(m.status)&&m.encoding==="pcm-s16le"&&m.channels===1&&m.bitDepth===16,"Saved original PCM audio is unavailable.");
 requireValid(Number.isInteger(m.sampleRate)&&m.sampleRate>=8000&&m.sampleRate<=192000&&Number.isSafeInteger(m.frames)&&m.frames>0&&m.bytes===m.frames*2&&Number.isSafeInteger(m.chunkCount)&&m.chunkCount>0&&m.chunkCount<=m.frames,"Invalid or empty recording.");
 const size=Math.max(1,Math.round(m.sampleRate*ANALYSIS_WINDOW_MS/1000)),hist=new Float64Array(BINS+1),activePeaks=new Float64Array(BINS+1),quietHist=new Float64Array(BINS+1),wave=new Float32Array(Math.min(120,m.frames));
 const edge=createEdgeDetector(m.sampleRate,ambientDb,ambientReference);
 let frames=0,energy=0,peak=0,clipped=0,quietFrames=0,zero=0,wCount=0,wEnergy=0,wPeak=0,activeFrames=0,activeEnergy=0,quietRun=0,longestQuiet=0,exactRun=0,longestExact=0,longestInternalExact=0;
 function finishWindow(){if(!wCount)return;edge.window(frames-wCount,frames,wEnergy,wPeak);const rms=dbfs(Math.sqrt(wEnergy/wCount));add(hist,rms);if(rms<=QUIET_DB){quietFrames+=wCount;add(quietHist,rms);}else {add(activePeaks,dbfs(wPeak));activeFrames+=wCount;activeEnergy+=wEnergy;}if(rms<=QUIET_DB){quietRun+=wCount;longestQuiet=Math.max(longestQuiet,quietRun);}else quietRun=0;wCount=wEnergy=wPeak=0;}
 for(let seq=0;seq<m.chunkCount;seq++){
  check();const c=await store.readChunk(id,seq);check();
  requireValid(c&&c.recordingId===id&&c.sequence===seq&&c.pcm instanceof ArrayBuffer&&c.pcm.byteLength>0&&c.pcm.byteLength<=1048576&&Number.isSafeInteger(c.frames)&&c.frames*2===c.pcm.byteLength&&frames+c.frames<=m.frames,"Missing or invalid original audio chunk.");
  const v=new DataView(c.pcm);
  for(let i=0;i<v.byteLength;i+=2){
   const raw=v.getInt16(i,true),x=raw/(raw<0?32768:32767),a=Math.abs(x),power=x*x;
   peak=Math.max(peak,a);energy+=power;if(a>=.999)clipped++;if(raw===0){zero++;exactRun++;longestExact=Math.max(longestExact,exactRun);}else {if(frames>exactRun)longestInternalExact=Math.max(longestInternalExact,exactRun);exactRun=0;}
   edge.sample(x);wCount++;wEnergy+=power;wPeak=Math.max(wPeak,a);
   const bin=Math.min(wave.length-1,Math.floor(frames/m.frames*wave.length));wave[bin]=Math.max(wave[bin],a);frames++;
   if(wCount===size)finishWindow();
  }
  onProgress(frames/m.frames);
 }
 finishWindow();check();requireValid(frames===m.frames,"Original audio length mismatch.");
 const current=await store.get(id);check();requireValid(current&&current.frames===m.frames&&current.chunkCount===m.chunkCount&&current.bytes===m.bytes&&current.status===m.status,"Recording changed during analysis.");
 const peakDb=dbfs(peak),rmsDb=dbfs(Math.sqrt(energy/frames)),typicalPeakDb=histQuantile(activePeaks,.9),quietRmsDb=quietFrames>=m.sampleRate*.5?histQuantile(quietHist,.5):null;
 return {edgeTrim:edge.bounds(frames),frames,sampleRate:m.sampleRate,seconds:frames/m.sampleRate,peakDb,rmsDb,typicalPeakDb,quietRmsDb,activeRmsDb:activeFrames?dbfs(Math.sqrt(activeEnergy/activeFrames)):null,activeSeconds:activeFrames/m.sampleRate,activePeakSpread:activeFrames?histQuantile(activePeaks,.9)-histQuantile(activePeaks,.1):null,longestQuietSeconds:longestQuiet/m.sampleRate,longestDigitalSilence:longestExact/m.sampleRate,longestInternalDigitalSilence:longestInternalExact/m.sampleRate,quietPercent:quietFrames/frames*100,clippedSamples:clipped,clippedPercent:clipped/frames*100,zeroPercent:zero/frames*100,wave:Array.from(wave)};
}
export function analysisAdvice(a){
 if(a.zeroPercent===100)return {label:"No audio signal",detail:"The saved samples are all zero. Check the microphone and listen to another recording."};
 if(a.clippedSamples>0)return {label:"Check for clipping",detail:"Some samples reach nearly full scale. Listen for distortion. Lowering playback gain cannot restore lost peaks."};
 if(a.typicalPeakDb===null)return {label:"Very quiet recording",detail:"No 50 ms window exceeded the quiet-level threshold. Listen to the original; a quiet voice may still be useful."};
 if(a.typicalPeakDb < -24)return {label:"Low recording level",detail:"Gentle gain may help if background noise permits. Speak naturally; do not strain your voice."};
 if(a.peakDb > -6)return {label:"Limited peak headroom",detail:"Some peaks are above the advisory −6 dBFS target. Listen before applying gain."};
 return {label:"Levels look reasonable",detail:"The measured peaks have headroom and no near-limit samples were found. Listen to confirm clarity, background noise and natural speech before approving."};
}
