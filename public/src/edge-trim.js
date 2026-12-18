/** Adaptive edge-only silence detection. Levels are a heuristic, not speech
 * recognition; don't crop when usable speech cannot be distinguished.
 */
export const EDGE_WINDOW_MS=50;
export const EDGE_TRIM_VERSION=3;
const level=a=>20*Math.log10(Math.max(1e-5,a));
export function createEdgeDetector(rate,ambientDb,ambientReference){
 const size=Math.max(1,Math.round(rate*EDGE_WINDOW_MS/1000));
 // Keep only two numbers per window, not raw PCM. A quiet percentile from
 // the actual recording accounts for changes since the ambient calibration.
 const rms=[],peaks=[];
 return {
  size,
  window(start,end,energy,peak){rms.push(level(Math.sqrt(energy/(end-start))));peaks.push(level(peak));},
  bounds(frames){
   const full={version:EDGE_TRIM_VERSION,sourceFrames:frames,sampleRate:rate,startFrame:0,endFrame:frames,leadingSilenceFrames:0,trailingSilenceFrames:0};
   if(rms.length<2)return full;
   const sorted=[...rms].sort((a,b)=>a-b),floor=sorted[Math.floor((sorted.length-1)*.1)];
   // The strongest pair of nearby windows is a speech-level proxy that
   // ignores an isolated microphone bump or click.
   let strong=-100;
   for(let i=1;i<rms.length;i++){
    strong=Math.max(strong,Math.min(rms[i-1],rms[i]));
    if(i>1)strong=Math.max(strong,Math.min(rms[i-2],rms[i]));
   }
   if(strong-floor<8)return full; // not enough signal/noise separation
   const reference=Number.isFinite(ambientReference?.upperDb)?Math.min(ambientReference.upperDb+2,floor+10):Number.isFinite(ambientDb)?Math.min(ambientDb+4,floor+10):-55;
   const threshold=Math.min(strong-8,Math.max(reference,floor+5));
   const active=rms.map((db,i)=>db>threshold||(db>threshold-6&&peaks[i]>threshold+12));
   let first=-1,last=-1;
   for(let i=0;i<active.length;i++){
    if(!active[i]||!(active[i-2]||active[i-1]||active[i+1]||active[i+2]))continue;
    if(first<0)first=i;last=i;
   }
   if(first<0)return full;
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
  for(let i=start;i<end;i++){const a=Math.abs(samples[i]);energy+=a*a;peak=Math.max(peak,a);}
  detector.window(start,end,energy,peak);
 }
 return detector.bounds(samples.length);
}
export function validEdgeTrim(trim,frames,rate){
 return Boolean(trim&&trim.sourceFrames===frames&&trim.sampleRate===rate&&Number.isSafeInteger(trim.startFrame)&&Number.isSafeInteger(trim.endFrame)&&trim.startFrame>=0&&trim.startFrame<trim.endFrame&&trim.endFrame<=frames);
}
export function currentEdgeTrim(trim,frames,rate){return trim?.version===EDGE_TRIM_VERSION&&validEdgeTrim(trim,frames,rate)&&Number.isSafeInteger(trim.leadingSilenceFrames)&&Number.isSafeInteger(trim.trailingSilenceFrames)&&trim.leadingSilenceFrames>=trim.startFrame&&trim.trailingSilenceFrames>=frames-trim.endFrame&&trim.leadingSilenceFrames+trim.trailingSilenceFrames<=frames;}
