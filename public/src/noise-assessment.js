/** Test whether the *recorded* sound resembles the matched room sample and
 * whether the actual gentle filter improves it without substantially changing
 * clearly audible speech. This is a conservative estimate, not recognition.
 * Only bounded excerpts are filtered, and no original samples are changed. */
import {validProfile,enhanceMono} from "./noise-reduction.js?v=smooth-noise-4";
import {profileFromSelection,refineNoiseProfile} from "./processing-engine.js?v=preserve-pauses-1";
import {bandPowers} from "./ambient-spectrum.js?v=1";
const db=energy=>10*Math.log10(Math.max(1e-12,energy));
const rms=s=>{let e=0;for(const x of s)e+=x*x;return e/Math.max(1,s.length);};
const yieldUI=()=>new Promise(r=>setTimeout(r,0));
const check=signal=>{if(signal?.aborted)throw Error("Noise check cancelled.");};
const result=(recommended,reason,details={})=>({version:1,recommended,reason,...details});
function shares(power,rate){
 const bands=Array.from(bandPowers(power,rate)),total=bands.reduce((a,b)=>a+b,0);
 return {total,shares:bands.map(v=>total?v/total:0)};
}
function compareSpeech(before,after){
 let cross=0,a=0,b=0;for(let i=0;i<before.length;i++){a+=before[i]**2;b+=after[i]**2;cross+=before[i]*after[i];}
 return {change:Math.abs(db(b)-db(a)),similarity:cross/Math.sqrt(Math.max(1e-24,a*b))};
}
export async function assessNoiseReduction(samples,rate,analysis,ambientProfile,{signal}={}){
 check(signal);
 if(!validProfile(ambientProfile)||ambientProfile.sampleRate!==rate)return result(false,"Run the ambient sound test before checking for background noise.");
 if(!analysis||analysis.zeroPercent===100||analysis.activeSeconds<.5)return result(false,"There isn’t enough clear sound to check background noise.");
 const calibration=shares(ambientProfile.power,rate),floor=db(calibration.total);
 if(floor < -65)return result(false,"The room was very quiet, so noise reduction is unlikely to help.");
 const size=Math.round(rate*.6),blocks=[];
 // Check the audio that will remain after the suggested edge trim, so a
 // noisy discarded introduction alone cannot turn noise reduction on.
 const trim=analysis.edgeTrim,first=Math.max(0,trim?.startFrame||0),last=Math.min(samples.length,trim?.endFrame||samples.length);
 const starts=[];for(let start=first;start+size<=last;start+=size)starts.push(start);
 if(last-first>=size&&starts.at(-1)!==last-size)starts.push(last-size);
 for(const start of starts){const end=start+size,view=samples.subarray(start,end),level=db(rms(view));blocks.push({start,end,level});}
 if(blocks.length<2)return result(false,"There isn’t enough audio to check the background sound separately.");
 const ordered=[...blocks].sort((a,b)=>a.level-b.level),speechLevel=ordered.at(-1).level;
 // Look for sustained quieter parts, including internal pauses, not simply
 // the weakest speech. Match the actual noise spectrum against calibration.
 const candidates=ordered.filter(w=>w.level>=Math.max(-58,floor-12,speechLevel-32)&&w.level<=Math.min(floor+10,speechLevel-9)).slice(0,8);
 if(!candidates.length)return result(false,"The recording is already quiet, or the background sound can’t be separated safely from your voice.");
 const matches=[];
 for(const block of candidates){
  check(signal);
  let p;try{p=profileFromSelection(samples,rate,block.start/rate,block.end/rate,{quantile:.5});}catch{continue;}
  const local=shares(p.power,rate);
  const similarity=local.shares.reduce((sum,v,i)=>sum+Math.min(v,calibration.shares[i]),0);
  if(similarity>=.72&&Math.abs(db(local.total)-floor)<=12)matches.push({...block,similarity});
  if(matches.length>=2)break;
 }
 if(!matches.length)return result(false,"The background sound in this recording doesn’t match the ambient sound test closely enough.");
 const {profile}=refineNoiseProfile(samples,rate,ambientProfile,analysis.edgeTrim);
 const matched={...profile,deviceId:"same-recording"};
 const filter=part=>enhanceMono(part,{enabled:true,profile:matched,sampleRate:rate,deviceId:"same-recording"});
 const reductions=[];
 for(const block of matches){
  check(signal);const before=samples.subarray(block.start,block.end);const after=filter(before);
  // Ignore the first/last 100 ms of each trial to avoid artificial cuts.
  const pad=Math.round(rate*.1),a=before.subarray(pad,before.length-pad),b=after.subarray(pad,after.length-pad);
  reductions.push(db(rms(a))-db(rms(b)));await yieldUI();
 }
 check(signal);const reduction=reductions.reduce((sum,x)=>sum+x,0)/reductions.length;
 if(reduction<3||reductions.some(x=>x<2))return result(false,"A trial of the filter made little difference to the background sound.",{reductionDb:reduction});
 // Check both stronger and less prominent clear speech against that same
 // exact filter. Do not automatically alter a voice that may be too quiet.
 const noiseLevel=Math.max(...matches.map(w=>w.level)),speech=ordered.filter(w=>w.level>=noiseLevel+10);
 if(!speech.length)return result(false,"Your voice and background sounds are too close in volume to safely choose this filter.");
 const examples=[speech.at(-1),speech[Math.floor((speech.length-1)*.25)]].filter((v,i,a)=>a.indexOf(v)===i);
 for(const block of examples){
  check(signal);const before=samples.subarray(block.start,block.end),after=filter(before),pad=Math.round(rate*.1);
  const comparison=compareSpeech(before.subarray(pad,before.length-pad),after.subarray(pad,after.length-pad));
  if(comparison.change>2.5||comparison.similarity<.92)return result(false,"The filter may change your voice too much, so it’s better to leave it off.",{reductionDb:reduction});
  await yieldUI();
 }
 check(signal);return result(true,"I found some steady background sound. A quick check suggests this filter can make it quieter while keeping your voice natural.",{reductionDb:reduction});
}
