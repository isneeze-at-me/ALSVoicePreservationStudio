/** Trial the same non-destructive filters used for the processed recording.
 * Compare sustained speech windows, not brief peaks or quiet pauses. */
import {currentEdgeTrim} from "./edge-trim.js?v=5";
import {compressMono,normalizeMono} from "./processing-engine.js?v=voice-filters-1";
const db=p=>10*Math.log10(Math.max(1e-12,p));
const q=(values,p)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*p)];};
const decision=(recommended,reason,extra={})=>({recommended,reason,...extra});
const check=signal=>{if(signal?.aborted)throw Error("Filter check cancelled.");};
const yieldUI=()=>new Promise(r=>setTimeout(r,0));
function level(samples,start,end){
 let sum=0;for(let i=start;i<end;i++)sum+=samples[i]*samples[i];
 return db(sum/Math.max(1,end-start));
}
function windows(samples,rate,start=0,end=samples.length){
 const size=Math.round(rate*.1),out=[];
 for(let at=start;at+size<=end;at+=size)out.push({start:at,end:at+size,level:level(samples,at,at+size)});
 return out;
}
function sustained(windows,predicate,rate){
 let longest=0,run=0,last=-1;
 for(const w of windows){if(predicate(w)){run=last===w.start?run+(w.end-w.start):w.end-w.start;longest=Math.max(longest,run);}else run=0;last=w.end;}
 return longest/rate;
}
export async function assessVoiceFilters(samples,rate,analysis,ambientReference,{signal}={}){
 check(signal);
 const trim=analysis?.edgeTrim,valid=currentEdgeTrim(trim,samples.length,rate);
 const first=valid?trim.startFrame:0,last=valid?trim.endFrame:samples.length;
 const removed=first+samples.length-last;
 const edgeTrim=removed>0?decision(true,"There’s extra quiet time before or after you speak. This keeps your natural pauses in the middle."):decision(false,"There’s no extra quiet time at the start or end that needs trimming.");
 const work=samples.subarray(first,last),coreStart=valid?Math.max(0,trim.leadingSilenceFrames-first):0,coreEnd=valid?Math.min(work.length,samples.length-trim.trailingSilenceFrames-first):work.length;
 const edges=[...windows(work,rate,0,coreStart),...windows(work,rate,coreEnd,work.length)];
 const edgeFloor=edges.length?q(edges.map(w=>w.level),.5):null;
 const background=Math.max(Number.isFinite(ambientReference?.floorDb)?ambientReference.floorDb:-70,edgeFloor??-70);
 const minimumActiveDb=Math.max(-50,Math.min(0,background+9));
 const levels=windows(work,rate,coreStart,coreEnd).filter(w=>w.level>=minimumActiveDb);
 const noSpeech=levels.length<5||analysis?.zeroPercent===100;
 const base={version:1,edgeTrim,minimumActiveDb};
 if(noSpeech)return {...base,compression:decision(false,"There isn’t enough clear speech to tell if evening out the volume would help."),normalize:decision(false,"There isn’t enough clear speech to adjust the volume safely.")};
 const originalLevels=levels.map(w=>w.level),quiet=q(originalLevels,.2),loud=q(originalLevels,.8),spread=loud-quiet;
 // A downward-only compressor preserves the quiet parts and limits how
 // much louder speech can stand out. The threshold adapts to this voice.
 const thresholdDb=Math.max(-36,Math.min(-18,quiet+5));
 let compression=decision(false,"Your voice is already fairly even, so this filter isn’t needed.",{thresholdDb});
 let compressed=null;
 if(analysis.clippedSamples>0)compression=decision(false,"Some loud parts may already sound distorted. This filter can’t undo that.",{thresholdDb});
 else if(levels.length>=15&&spread>=14&&sustained(levels,w=>w.level<=quiet+3,rate)>=.3&&sustained(levels,w=>w.level>=loud-3,rate)>=.3){
  const trial=compressMono(work,rate,{thresholdDb});
  const after=levels.map(w=>level(trial,w.start,w.end)),afterQuiet=q(after,.2),afterLoud=q(after,.8),afterSpread=afterLoud-afterQuiet;
  // Avoid flattening expression, pumping down quieter speech, or turning
  // essentially the whole voice down instead of evening it out.
  const quietChanges=levels.map((w,i)=>w.level<=quiet+3?w.level-after[i]:null).filter(v=>v!==null);
  const improvement=spread-afterSpread;
  if(improvement>=2.5&&afterSpread>=6&&q(quietChanges,.8)<=1.5&&Math.abs(q(after,.5)-q(originalLevels,.5))<=4){
   compression=decision(true,"Some parts of your voice are much louder than others. A quick check suggests this filter will make them easier to listen to without making the quieter parts softer.",{thresholdDb,improvementDb:improvement});
   compressed=trial;
  }else compression=decision(false,"The filter would make little difference or might make quieter parts harder to hear.",{thresholdDb,improvementDb:improvement});
 }
 await yieldUI();check(signal);
 const normalizeInput=compressed||work;
 let normalize=decision(false,"Your voice is already at a comfortable volume.");
 if(analysis.clippedSamples>0)normalize=decision(false,"Some loud parts may already sound distorted. Changing the volume can’t repair that.");
 else{
  const trial=normalizeMono(normalizeInput,rate,{minimumActiveDb});
  const before=levels.map(w=>level(normalizeInput,w.start,w.end)),after=levels.map(w=>level(trial.samples,w.start,w.end));
  const beforeMean=db(before.reduce((sum,v)=>sum+10**(v/10),0)/before.length);
  const afterMean=db(after.reduce((sum,v)=>sum+10**(v/10),0)/after.length);
  const target=-20.5,closer=Math.abs(beforeMean-target)-Math.abs(afterMean-target);
  const peak=trial.samples.reduce((p,x)=>Math.max(p,Math.abs(x)),0);
  if(Math.abs(trial.gainDb)>=2&&closer>=1.5&&peak<.999)
   normalize=decision(true,trial.gainDb>0?"Your voice is a little quiet. Turning up the volume should make it easier to hear.":"Some parts are a little loud. Turning down the overall volume should make listening more comfortable.",{gainDb:trial.gainDb});
  else if(trial.gainDb<=-2&&analysis.peakDb>-3&&peak<=.502)
   normalize=decision(true,"Some parts are quite loud. Turning down the overall volume gives them more room and makes them more comfortable to listen to.",{gainDb:trial.gainDb});
  else if(trial.gainDb>0&&closer<1.5)normalize=decision(false,"Turning up the volume would make little difference, so it’s better left as it is.");
 }
 check(signal);return {...base,compression,normalize};
}
