/** Conservative edge-only silence detection. Window levels are a heuristic,
 * not speech recognition. Keep a protective margin around any audible signal.
 */
export const EDGE_WINDOW_MS=50;
export function createEdgeDetector(rate,ambientDb){
 const size=Math.max(1,Math.round(rate*EDGE_WINDOW_MS/1000));
 // Match the measured background when available, but never raise the
 // threshold above the studio's ambient limit. Preserve possible speech
 // near the threshold with a separate peak check and a boundary margin.
 const threshold=Number.isFinite(ambientDb)?Math.min(-38,Math.max(-65,ambientDb+2)):-45;
 const rmsLimit=10**(threshold/20),peakLimit=10**((threshold+10)/20);
 let first=null,last=null;
 return {
  size,
  window(start,end,energy,peak){
   if(Math.sqrt(energy/(end-start))>rmsLimit||peak>peakLimit){
    if(first===null)first=start;
    last=end;
   }
  },
  bounds(frames){
   // Up to one second, including uncertainty within the boundary window.
   // Never delete an entire recording if no audible signal is detected.
   const padding=Math.max(0,Math.floor(rate)-size);
   return {sourceFrames:frames,sampleRate:rate,startFrame:first===null?0:Math.max(0,first-padding),endFrame:last===null?frames:Math.min(frames,last+padding)};
  }
 };
}
export function findEdgeTrim(samples,rate,ambientDb){
 const detector=createEdgeDetector(rate,ambientDb);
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
