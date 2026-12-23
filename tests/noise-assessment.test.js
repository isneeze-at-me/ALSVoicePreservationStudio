import test from "node:test";
import assert from "node:assert/strict";
import {assessNoiseReduction} from "../public/src/noise-assessment.js";
import {profileFromSelection} from "../public/src/processing-engine.js";
import {recommendProcessing} from "../public/src/processing-options.js";
function fixture(kind,rate=16000){
 let seed=1121;
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1;};
 const noise=(i,amp)=>kind==="rumble"?amp*Math.sin(2*Math.PI*50*i/rate):amp*rnd();
 const ambient=Float32Array.from({length:rate*2},(_,i)=>noise(i,.015));
 const profile=profileFromSelection(ambient,rate,0,2);
 const samples=Float32Array.from({length:rate*7},(_,i)=>{
  const t=i/rate,voice=t>=2&&t<5?(kind==="weak"?.016:.15)*(Math.sin(2*Math.PI*180*t)+.4*Math.sin(2*Math.PI*420*t)):0;
  return voice+(kind==="clean"?.0002*rnd():kind==="mismatch"?.017*Math.sin(2*Math.PI*3000*t):noise(i,.015));
 });
 return {samples,profile,rate,analysis:{activeSeconds:3,zeroPercent:0,activeRmsDb:-20,peakDb:-14,clippedSamples:0,activePeakSpread:10,edgeTrim:{version:5,sourceFrames:samples.length,sampleRate:rate,leadingSilenceFrames:rate*2,trailingSilenceFrames:rate*2,startFrame:rate,endFrame:rate*6}}};
}
test("inspect real audio excerpts and automatically recommend useful reduction of broadband noise and low-frequency rumble",async()=>{
 for(const [kind,rate] of [["fan",16000],["rumble",32000]]){
  const f=fixture(kind,rate),before=new Float32Array(f.samples);
  const assessment=await assessNoiseReduction(f.samples,f.rate,f.analysis,f.profile);
  assert.equal(assessment.recommended,true,kind);assert.ok(assessment.reductionDb>=3);assert.deepEqual(f.samples,before);
  assert.equal(recommendProcessing({...f.analysis,noiseAssessment:assessment}).noise.on,true);
 }
});
test("clean recording, unmatched sound and weak speech do not automatically enable noise reduction",async()=>{
 for(const kind of ["clean","mismatch","weak"]){
  const f=fixture(kind),assessment=await assessNoiseReduction(f.samples,f.rate,f.analysis,f.profile);
  assert.equal(assessment.recommended,false,kind);assert.equal(recommendProcessing({...f.analysis,noiseAssessment:assessment}).noise.on,false);
 }
 const f=fixture("fan");assert.equal((await assessNoiseReduction(f.samples,f.rate,f.analysis,null)).recommended,false);
 const c=new AbortController();c.abort();await assert.rejects(assessNoiseReduction(f.samples,f.rate,f.analysis,f.profile,{signal:c.signal}),/cancelled/);
});
test("noise found in discarded silence alone does not enable reduction",async()=>{
 const f=fixture("fan");for(let i=f.rate;i<f.rate*6;i++){
  f.samples[i]=i>=f.rate*2&&i<f.rate*5?.15*Math.sin(i*.08):0;
 }
 assert.equal((await assessNoiseReduction(f.samples,f.rate,f.analysis,f.profile)).recommended,false);
});
