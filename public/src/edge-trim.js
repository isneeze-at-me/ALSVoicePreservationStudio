import {windowBands,spectralEndpoints} from "./ambient-spectrum.js?v=1";
/** Adaptive edge-only silence detection. Levels are a heuristic, not speech
 * recognition; don't crop when usable speech cannot be distinguished.
 */
export const EDGE_WINDOW_MS=50;
export const EDGE_TRIM_VERSION=5;
const level=a=>20*Math.log10(Math.max(1e-5,a));
export function createEdgeDetector(rate,ambientDb,ambientReference){
 const size=Math.max(1,Math.round(rate*EDGE_WINDOW_MS/1000));
 // Keep only compact levels per window, not raw PCM. A quiet percentile from
 // the actual recording accounts for changes since the ambient calibration.
 const rms=[],peaks=[],speechRms=[],speechPeaks=[],spectra=[];
 const spectral=Array.isArray(ambientReference?.bands),windowSamples=spectral?new Float32Array(size):null;let windowCount=0;
 // Four cascaded high-pass stages suppress low-frequency rumble in the
 // detector only. The original PCM is never filtered by edge inspection.
 const alpha=Math.exp(-2*Math.PI*250/rate),previous=new Float64Array(4),filtered=new Float64Array(4);
 let bandEnergy=0,bandPeak=0;
 const quantile=(values,p)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*p)];};
 const edgeCount=Math.max(1,Math.round(1000/EDGE_WINDOW_MS));
 const head=values=>values.slice(0,edgeCount),tail=values=>values.slice(-edgeCount);
 const floorFor=values=>Math.min(quantile(values,.1),quantile(head(values),.2),quantile(tail(values),.2));
 const strongest=values=>{
  let strong=-100;
  for(let i=1;i<values.length;i++){
   strong=Math.max(strong,Math.min(values[i-1],values[i]));
   if(i>1)strong=Math.max(strong,Math.min(values[i-2],values[i]));
  }
  return strong;
 };
 function endpoints(values,peaks,referenceDb){
  const floor=floorFor(values),strong=strongest(values);
  if(strong-floor<8)return null;
  const reference=Number.isFinite(referenceDb)?Math.min(referenceDb,floor+10):-55;
  const threshold=Math.min(strong-8,Math.max(reference,floor+5));
  const active=values.map((db,i)=>db>threshold||(db>threshold-6&&peaks[i]>threshold+12));
  let first=-1,last=-1;
  for(let i=0;i<active.length;i++){
   if(!active[i]||!(active[i-2]||active[i-1]||active[i+1]||active[i+2]))continue;
   if(first<0)first=i;last=i;
  }
  return first<0?null:{first,last};
 }
 return {
  size,
  sample(x){
   if(spectral)windowSamples[windowCount++]=x;
   for(let k=0;k<4;k++){
    const input=x;x=alpha*(filtered[k]+input-previous[k]);previous[k]=input;filtered[k]=x;
   }
   bandEnergy+=x*x;bandPeak=Math.max(bandPeak,Math.abs(x));
  },
  window(start,end,energy,peak){
   if(spectral){spectra.push(windowBands(windowSamples.subarray(0,windowCount),rate));windowCount=0;}
   rms.push(level(Math.sqrt(energy/(end-start))));peaks.push(level(peak));
   speechRms.push(level(Math.sqrt(bandEnergy/(end-start))));speechPeaks.push(level(bandPeak));bandEnergy=bandPeak=0;
  },
  bounds(frames){
   const full={version:EDGE_TRIM_VERSION,sourceFrames:frames,sampleRate:rate,startFrame:0,endFrame:frames,leadingSilenceFrames:0,trailingSilenceFrames:0};
   if(rms.length<2)return full;
   const reference=Number.isFinite(ambientReference?.upperDb)?ambientReference.upperDb+2:Number.isFinite(ambientDb)?ambientDb+4:undefined;
   const broadband=endpoints(rms,peaks,reference);
   // Only switch a boundary to speech-band evidence when that edge is
   // dominated by rumble AND the band has a clearly distinct speech signal.
   // Otherwise retain broadband detection to protect low/quiet voices.
   const bandFloor=floorFor(speechRms);
   const bandContrast=strongest(speechRms)-bandFloor;
   const bandReference=Number.isFinite(ambientReference?.speechBandDb)?Math.min(ambientReference.speechBandDb+4,bandFloor+6):bandFloor+5;
   const band=bandContrast>=15?endpoints(speechRms,speechPeaks,bandReference):null;
   const rumble=edge=>quantile(edge(rms),.5)-quantile(edge(speechRms),.5)>=10&&quantile(edge(speechRms),.8)<=bandFloor+6;
   const spectralResult=spectral?spectralEndpoints(spectra,ambientReference.bands,rate):null;
   if(!broadband&&!band&&!spectralResult)return full;
   const first=spectralResult?.head?.first??(band&&rumble(head)?band.first:broadband?.first??0);
   const last=spectralResult?.tail?.last??(band&&rumble(tail)?band.last:broadband?.last??rms.length-1);
   if(first>last)return full;
   // Allow up to 50 ms for window uncertainty and extra margin for MP3
   // encoder padding. Keep natural pauses between the detected endpoints.
   const padding=Math.max(0,Math.floor(rate*.9)-size);
   const leadingSilenceFrames=first*size,trailingSilenceFrames=Math.max(0,frames-(last+1)*size);
   return {...full,leadingSilenceFrames,trailingSilenceFrames,startFrame:leadingSilenceFrames>rate?Math.max(0,leadingSilenceFrames-padding):0,endFrame:trailingSilenceFrames>rate?frames-Math.max(0,trailingSilenceFrames-padding):frames};
  }
 };
}
export function findEdgeTrim(samples,rate,ambientDb,ambientReference){
 const detector=createEdgeDetector(rate,ambientDb,ambientReference);
 for(let start=0;start<samples.length;start+=detector.size){
  const end=Math.min(samples.length,start+detector.size);let energy=0,peak=0;
  for(let i=start;i<end;i++){const a=Math.abs(samples[i]);detector.sample(samples[i]);energy+=a*a;peak=Math.max(peak,a);}
  detector.window(start,end,energy,peak);
 }
 return detector.bounds(samples.length);
}
export function validEdgeTrim(trim,frames,rate){
 return Boolean(trim&&trim.sourceFrames===frames&&trim.sampleRate===rate&&Number.isSafeInteger(trim.startFrame)&&Number.isSafeInteger(trim.endFrame)&&trim.startFrame>=0&&trim.startFrame<trim.endFrame&&trim.endFrame<=frames);
}
export function currentEdgeTrim(trim,frames,rate){return trim?.version===EDGE_TRIM_VERSION&&validEdgeTrim(trim,frames,rate)&&Number.isSafeInteger(trim.leadingSilenceFrames)&&Number.isSafeInteger(trim.trailingSilenceFrames)&&trim.leadingSilenceFrames>=trim.startFrame&&trim.trailingSilenceFrames>=frames-trim.endFrame&&trim.leadingSilenceFrames+trim.trailingSilenceFrames<=frames;}
