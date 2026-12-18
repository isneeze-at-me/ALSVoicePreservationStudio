import test from "node:test";import assert from "node:assert/strict";import {analyzeRecording,analysisAdvice} from "../public/src/recording-analysis.js";
function fixture(samples,split=400){const id="a",chunks=[];for(let i=0;i<samples.length;i+=split){const a=samples.slice(i,i+split),pcm=new ArrayBuffer(a.length*2),v=new DataView(pcm);a.forEach((s,j)=>v.setInt16(j*2,s,true));chunks.push({recordingId:id,sequence:chunks.length,frames:a.length,pcm});}const m={id,status:"completed",encoding:"pcm-s16le",channels:1,bitDepth:16,sampleRate:8000,frames:samples.length,bytes:samples.length*2,chunkCount:chunks.length};return {id,chunks,get:async()=>m,readChunk:async(_,i)=>chunks[i]};}
test("analysis measures actual PCM without modifying it; windows cross chunk boundaries",async()=>{const samples=Array.from({length:8000},(_,i)=>i<4000?32:8192),s=fixture(samples,333),before=s.chunks.map(c=>Array.from(new Uint8Array(c.pcm)));const a=await analyzeRecording(s,s.id);assert.equal(a.seconds,1);assert.ok(Math.abs(a.peakDb+12.04)<.02);assert.equal(a.quietPercent,50);assert.ok(Math.abs(a.quietRmsDb+60)<1);assert.equal(a.clippedSamples,0);assert.deepEqual(s.chunks.map(c=>Array.from(new Uint8Array(c.pcm))),before);assert.equal(a.wave.length,120);});
test("clipped, silent, corrupt and cancelled inputs handled",async()=>{const c=fixture([-32768,32767,0]);const a=await analyzeRecording(c,c.id);assert.equal(a.clippedSamples,2);assert.equal(analysisAdvice(a).label,"Check for clipping");const s=fixture([0,0]);assert.equal(analysisAdvice(await analyzeRecording(s,s.id)).label,"No audio signal");s.chunks[0].frames=1;await assert.rejects(analyzeRecording(s,s.id),/invalid original/);const abort=new AbortController();abort.abort();await assert.rejects(analyzeRecording(c,c.id,{signal:abort.signal}),/cancelled/);});

test("inspection finds edge crop across chunk boundaries without cutting internal pauses",async()=>{
 const rate=8000,samples=new Int16Array(rate*12);
 samples.fill(15000,rate*3,rate*4);samples.fill(12000,rate*7,rate*8);
 const s=fixture(samples,333),a=await analyzeRecording(s,s.id);
 assert.deepEqual(a.edgeTrim,{version:5,sourceFrames:samples.length,sampleRate:rate,startFrame:rate*2+1200,endFrame:rate*9-1200,leadingSilenceFrames:rate*3,trailingSilenceFrames:rate*4});
 assert.equal(a.seconds,12);
});

test("exact edge gaps do not contribute to the internal silence option",async()=>{
 const rate=8000,samples=new Int16Array(rate*14);samples.fill(10000,rate*6,rate*8);
 const s=fixture(samples),a=await analyzeRecording(s,s.id);assert.equal(a.longestDigitalSilence,6);assert.equal(a.longestInternalDigitalSilence,0);
});

test("low-frequency rumble at both edges does not mask quiet speech",async()=>{
 const rate=8000,samples=Int16Array.from({length:rate*30},(_,i)=>{
  const t=i/rate,rumble=(.01+.01*Math.sin(t*3))*Math.sin(2*Math.PI*40*t);
  const noise=.0015*Math.sin(2*Math.PI*1800*t);
  const voice=t>=6&&t<20?.035*Math.sin(2*Math.PI*320*t)+.012*Math.sin(2*Math.PI*1100*t):0;
  return Math.round(32767*(rumble+noise+voice));
 });
 const a=await analyzeRecording(fixture(samples,333),"a",{ambientDb:-40,ambientReference:{upperDb:-38,speechBandDb:-57}});
 assert.ok(a.edgeTrim.startFrame/rate>=5&&a.edgeTrim.startFrame/rate<6);
 assert.ok(a.edgeTrim.endFrame/rate>20&&a.edgeTrim.endFrame/rate<=21);
});
test("short edge gaps are detected even when continuous speech occupies over 90 percent",async()=>{
 const rate=8000,samples=new Int16Array(rate*64);
 for(let i=2*rate;i<62*rate;i++)samples[i]=Math.round(3932*Math.sin(i*.19));
 const a=await analyzeRecording(fixture(samples,333),"a",{ambientDb:-55});
 assert.equal(a.edgeTrim.startFrame,9200);
 assert.equal(a.edgeTrim.endFrame,samples.length-9200);
});
