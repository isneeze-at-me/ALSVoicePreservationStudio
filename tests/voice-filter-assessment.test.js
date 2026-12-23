import test from "node:test";
import assert from "node:assert/strict";
import {assessVoiceFilters} from "../public/src/voice-filter-assessment.js";
import {findEdgeTrim} from "../public/src/edge-trim.js";
import {renderEnhanced} from "../public/src/processing-engine.js";
import {recommendProcessing} from "../public/src/processing-options.js";
function voice(kind,rate=16000){
 const samples=Float32Array.from({length:rate*10},(_,i)=>{
  const t=i/rate;if(t<2||t>=8)return kind==="noisy"?.02*Math.sin(i*.4):0;
  const amp=kind==="uneven"?(t<4||t>=6?.04:.38):kind==="quietuneven"?(t<4||t>=6?.012:.13):kind==="quiet"?.03:kind==="loud"?.7:kind==="shortpeak"?(t>=4&&t<4.1?.8:.14):kind==="noisy"?.025:.14;
  return amp*Math.sin(i*.11)+(kind==="noisy"?.02*Math.sin(i*.4):0);
 });
 const analysis={edgeTrim:findEdgeTrim(samples,rate),zeroPercent:0,activeSeconds:6,activeRmsDb:-20,clippedSamples:0,peakDb:20*Math.log10(samples.reduce((p,x)=>Math.max(p,Math.abs(x)),0))};
 return {samples,analysis,rate};
}
const energy=(s,start,end)=>10*Math.log10(s.subarray(start,end).reduce((x,v)=>x+v*v,0)/(end-start));
test("compression trial enables only sustained uneven speech and the actual PCM filter reduces loud portions without raising quiet ones",async()=>{
 for(const [kind,rate] of [["uneven",16000],["quietuneven",48000]]){
  const f=voice(kind,rate),before=f.samples.slice(),check=await assessVoiceFilters(f.samples,rate,f.analysis,null);
  assert.equal(check.compression.recommended,true,kind);assert.ok(check.compression.improvementDb>=2.5);
  assert.equal(recommendProcessing({...f.analysis,voiceAssessment:check}).compression.on,true);
  const output=await renderEnhanced(f.samples,rate,{compression:true},{voiceAssessment:check});
  const v=new DataView(await output.blob.arrayBuffer()),after=Float32Array.from({length:output.frames},(_,i)=>v.getInt16(44+i*2,true)/32768);
  const quietBefore=energy(f.samples,rate*3,rate*3.5),quietAfter=energy(after,rate*3,rate*3.5);
  const loudBefore=energy(f.samples,rate*5,rate*5.5),loudAfter=energy(after,rate*5,rate*5.5);
  assert.ok(Math.abs(quietAfter-quietBefore)<.5,kind);assert.ok(loudBefore-loudAfter>2.5,kind);
  assert.equal(output.frames,f.samples.length);assert.deepEqual(before,f.samples);
 }
});
test("steady speech, isolated peaks, clipping and inseparable background do not trigger compression",async()=>{
 for(const kind of ["steady","shortpeak","noisy"]){
  const f=voice(kind);const assessment=await assessVoiceFilters(f.samples,f.rate,f.analysis,kind==="noisy"?{floorDb:-37}:null);
  assert.equal(assessment.compression.recommended,false,kind);
 }
 const f=voice("uneven");f.analysis.clippedSamples=1;
 const assessment=await assessVoiceFilters(f.samples,f.rate,f.analysis,null);
 assert.equal(assessment.compression.recommended,false);assert.equal(assessment.normalize.recommended,false);
});
test("volume trial boosts quiet voice, lowers loud voice, leaves steady voice alone; trim removes only detected ends",async()=>{
 for(const kind of ["quiet","loud","steady"]){
  const f=voice(kind),assessment=await assessVoiceFilters(f.samples,f.rate,f.analysis,null);
  assert.equal(assessment.normalize.recommended,kind!=="steady",kind);
  if(kind!=="steady")assert.equal(assessment.normalize.gainDb>0,kind==="quiet");
  assert.equal(assessment.edgeTrim.recommended,true);
  const w=await renderEnhanced(f.samples,f.rate,{edgeTrim:true,normalize:assessment.normalize.recommended},{edgeTrim:f.analysis.edgeTrim,voiceAssessment:assessment});
  assert.equal(w.frames,f.analysis.edgeTrim.endFrame-f.analysis.edgeTrim.startFrame);
  assert.ok(w.frames<f.samples.length);
 }
});
