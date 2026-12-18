import test from "node:test";
import assert from "node:assert/strict";
import {findEdgeTrim} from "../public/src/edge-trim.js";
import {ambientSilenceReference} from "../public/src/ambient-sample.js";
import {profileFromSelection,renderEnhanced} from "../public/src/processing-engine.js";
import {analyzeRecording} from "../public/src/recording-analysis.js";
import {recommendProcessing} from "../public/src/processing-options.js";
const tone=(t,hz)=>Math.sin(2*Math.PI*hz*t);
function scenario(rate,kind){
 let seed=123;const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32)*2-1;
 const bg=(t,cal=false)=>kind==="rumble"?.035*(.5+.5*tone(t,.7))*tone(t,43)+.001*rand():kind==="fan"?.015*tone(t,470)+.006*tone(t,940)+.002*rand():kind==="hiss"?.014*rand():kind==="mixed"?.01*tone(t,55)+.006*tone(t,1000)+.003*rand():kind==="asymmetric"?(cal||t<6?.008:.014)*tone(t,56)+.002*rand():.002*rand();
 const ambient=Float32Array.from({length:rate*3},(_,i)=>bg(i/rate,true));
 const profile={...profileFromSelection(ambient,rate,0,3),deviceId:"mic"};
 const reference=ambientSilenceReference({profile,audio:new Blob(["calibration"]),capturedAt:1},{microphoneId:"mic",sampleRate:rate});
 const samples=Float32Array.from({length:rate*12},(_,i)=>{
  const t=i/rate,start=kind==="edge"?0:3,end=kind==="edge"?12:9;
  let x=bg(t);
  if(kind!=="allNoise"&&t>=start&&t<end){
   const k=kind==="quiet"?.004:kind==="low"?.015:.025;
   x+=k*(tone(t,kind==="low"?105:220)+.4*tone(t,kind==="low"?210:440)+.2*tone(t,kind==="low"?315:880))*(.7+.3*tone(t,3));
  }
  return x;
 });
 return {samples,reference,profile};
}
for(const rate of [8000,16000,44100,48000])test("ambient spectrum distinguishes varied edge noise at "+rate+" Hz",()=>{
 for(const kind of ["rumble","fan","hiss","mixed","quiet","low","asymmetric","edge","allNoise"]){
  const {samples,reference}=scenario(rate,kind);
  const crop=findEdgeTrim(samples,rate,undefined,reference);
  if(kind==="edge"||kind==="allNoise"){
   assert.equal(crop.startFrame,0,kind);assert.equal(crop.endFrame,samples.length,kind);
  }else{
   assert.ok(crop.startFrame>=2*rate&&crop.startFrame<3*rate,kind+" leading "+crop.startFrame/rate);
   assert.ok(crop.endFrame>9*rate&&crop.endFrame<=10*rate,kind+" trailing "+crop.endFrame/rate);
  }
 }
});
test("spectral crop from actual stored PCM is recommended and keeps its bounds across effects",async()=>{
 const rate=16000,{samples,reference,profile}=scenario(rate,"mixed"),pcm=Int16Array.from(samples,x=>Math.round(x*32767)),id="record",chunks=[];
 for(let i=0;i<pcm.length;i+=333){const part=pcm.slice(i,i+333);chunks.push({recordingId:id,sequence:chunks.length,frames:part.length,pcm:part.buffer});}
 const m={id,status:"completed",encoding:"pcm-s16le",channels:1,bitDepth:16,sampleRate:rate,frames:pcm.length,bytes:pcm.byteLength,chunkCount:chunks.length};
 const inspection=await analyzeRecording({get:async()=>m,readChunk:async(_,i)=>chunks[i]},id,{ambientReference:reference});
 assert.equal(recommendProcessing(inspection).edgeTrim.on,true);
 const c=inspection.edgeTrim;
 assert.ok(c.startFrame>=2*rate&&c.startFrame<3*rate);
 assert.ok(c.endFrame>9*rate&&c.endFrame<=10*rate);
 for(const choices of [{},{normalize:true},{compression:true},{noise:true}]){
  const wav=await renderEnhanced(samples,rate,{...choices,edgeTrim:true},{ambientProfile:profile,edgeTrim:c});
  assert.equal(wav.frames,c.endFrame-c.startFrame);
 }
 const original=await renderEnhanced(samples,rate,{edgeTrim:false},{edgeTrim:c});
 assert.equal(original.frames,m.frames);
});
