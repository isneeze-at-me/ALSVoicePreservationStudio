import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {encodeProcessedMp3,validateMp3Frames,processingChoices} from "../public/src/processed-audio.js";
import {currentEdgeTrim} from "../public/src/edge-trim.js";
import {encodePreview,renderEnhanced} from "../public/src/processing-engine.js";
import {recordingStatus} from "../public/src/recording-status.js";
const context=vm.createContext({console});vm.runInContext(readFileSync(new URL("../public/vendor/lamejs/lame.min.js",import.meta.url),"utf8"),context);
const Encoder=context.lamejs.Mp3Encoder;
test("local encoder produces real complete mono MPEG-1 Layer III at 192 kbps",async()=>{
 for(const rate of [32000,44100,48000]){
  const samples=Float32Array.from({length:rate/4},(_,i)=>.15*Math.sin(i*.1));
  const a=await encodeProcessedMp3({blob:encodePreview(samples,rate),frames:samples.length,sampleRate:rate},{Encoder});
  assert.equal(a.blob.type,"audio/mpeg");assert.equal(a.bitrate,192);
  const data=new Uint8Array(await a.blob.arrayBuffer());assert.equal(validateMp3Frames(data).sampleRate,rate);
  assert.equal((data[3]>>6),3);assert.throws(()=>validateMp3Frames(data.slice(0,-1)));
 }
});
test("processing status only reflects a ready current 192 kbps file; all deselections persist",()=>{
 assert.deepEqual(processingChoices({noise:false,silence:true,compression:true}),{edgeTrim:false,normalize:false,noise:false,compression:true});
 for(const state of ["pending","failed"])assert.equal(recordingStatus({}, {processing:{state,bitrate:192,bytes:100}}).processed,false);
 assert.equal(recordingStatus({}, {processing:{state:"ready",bitrate:192,bytes:100}}).processed,true);
});
test("post-processing automatically regenerates after inspection and toggles, with player above options",()=>{
 const h=readFileSync(new URL("../public/post-processing.html",import.meta.url),"utf8"),s=readFileSync(new URL("../public/src/post-processing-page.js",import.meta.url),"utf8");
 assert.doesNotMatch(h+s,/Prepare Enhanced Audio|processing-generate/);
 assert.ok(h.indexOf('id="processing-original"')<h.indexOf('id="processing-options"'));
 assert.ok(h.indexOf('id="processing-meter"')<h.indexOf('id="processing-options"'));
 assert.match(s,/Audio File Inspection Completed";void generateProcessed\(\)/);
 assert.match(s,/choices\[option.key\]=!choices\[option.key\];updateOptions\(\);void generateProcessed\(\)/);
});
test("processing tries automatic first device save and offers manual Save only when access is needed",()=>{
 const h=readFileSync(new URL("../public/post-processing.html",import.meta.url),"utf8"),s=readFileSync(new URL("../public/src/post-processing-page.js",import.meta.url),"utf8");
 assert.match(h,/id="processing-save-mp3"[^>]*hidden/);
 assert.match(s,/prior\?null:await store.getSaveFolder\(\)/);
 assert.match(s,/automatic:true,rememberedFolder/);
 assert.match(s,/catch\(e\)\{if\(current\(\)\)\{renderStatus.textContent=.*offerMp3Save/);
});
test("opening a processed recording reads its existing MP3 without inspecting, encoding or saving",async()=>{
 const source=readFileSync(new URL("../public/src/post-processing-page.js",import.meta.url),"utf8");
 const fn=source.slice(source.indexOf("async function restoreProcessedOnLoad(v,"),source.indexOf("async function analyzeOnLoad()"));
 const artifact={token:"current",state:"ready",bitrate:192,blob:new Blob(["existing"],{type:"audio/mpeg"}),choices:{noise:true,edgeTrim:true},inspection:{peakDb:-12,noiseReductionVersion:4,edgeTrim:{version:5,sourceFrames:100,sampleRate:48000,startFrame:0,endFrame:100,leadingSilenceFrames:0,trailingSilenceFrames:0}},levels:{peaks:new Float32Array([.25])}};
 const events=[],nodes={};const sandbox=vm.createContext({version:1,currentEdgeTrim,record:{id:"story",frames:100,sampleRate:48000,deviceCopy:{processing:{state:"ready"}}},db:{getProcessedAudio:async()=>artifact,getProcessedDevice:async()=>({token:"current"})},showNoiseMeasurement(){},showAnalysis:(analysis,opts)=>events.push(["reuse",analysis,opts.reuse]),renderStatusRow(){},$:(id)=>nodes[id]??=( {} ),updatePreviewButtons:()=>events.push(["playback"]),analysisHeading:{},progress:{},analysisStatus:{},renderStatus:{},offerMp3Save:()=>events.push(["offer"]),enhancedWav:null,enhancedLevels:null,resetEdgeRecommendation:false,NOISE_REDUCTION_VERSION:4,ambientAvailable:true,generateProcessed:()=>events.push(["upgrade"])});
 vm.runInContext(fn,sandbox);
 assert.equal(await sandbox.restoreProcessedOnLoad(1),true);
 assert.equal(sandbox.enhancedWav,artifact);assert.equal(sandbox.enhancedLevels,artifact.levels);
 assert.deepEqual(events,[["reuse",artifact.inspection,true],["playback"]]);
 assert.equal(sandbox.analysisHeading.textContent,"Audio File Inspection Completed");
 // Old noise reduction is regenerated with saved inspection, not re-cropped.
 artifact.inspection.noiseReductionVersion=3;events.length=0;
 assert.equal(await sandbox.restoreProcessedOnLoad(1),true);
 assert.deepEqual(events, [["reuse",artifact.inspection,true],["playback"],["upgrade"]]);
 events.length=0;sandbox.ambientAvailable=false;
 assert.equal(await sandbox.restoreProcessedOnLoad(1),true);
 assert.deepEqual(events, [["reuse",artifact.inspection,true],["playback"]]);
 assert.match(sandbox.renderStatus.textContent,/Repeat Ambient Test/);
 sandbox.ambientAvailable=true;events.length=0;
 assert.equal(await sandbox.restoreProcessedOnLoad(1,{refreshNoise:false}),true);
 assert.deepEqual(events, [["reuse",artifact.inspection,true],["playback"]]);
 // Even with no ambient sample, an old shortened MP3 can restore pauses
 // when noise reduction is off. Current unshortened derivatives stay cached.
 artifact.inspection.noiseReductionVersion=4;artifact.choices.noise=false;artifact.choices.silence=true;events.length=0;sandbox.ambientAvailable=false;
 assert.equal(await sandbox.restoreProcessedOnLoad(1),true);
 assert.deepEqual(events, [["reuse",artifact.inspection,true],["playback"],["upgrade"]]);
 delete artifact.choices.silence;sandbox.ambientAvailable=true;events.length=0;
 assert.equal(await sandbox.restoreProcessedOnLoad(1),true);
 assert.deepEqual(events, [["reuse",artifact.inspection,true],["playback"]]);
 // Legacy artifacts without corrected crop settings must regenerate once.
 artifact.inspection.edgeTrim.version=4;artifact.choices.edgeTrim=false;events.length=0;
 assert.equal(await sandbox.restoreProcessedOnLoad(1),false);
 assert.equal(sandbox.resetEdgeRecommendation,true);
 sandbox.resetEdgeRecommendation=false;artifact.inspection.edgeTrim.startFrame=10;
 assert.equal(await sandbox.restoreProcessedOnLoad(1),false);
 assert.equal(sandbox.resetEdgeRecommendation,false);
 artifact.inspection=null;artifact.levels=null;events.length=0;
 assert.equal(await sandbox.restoreProcessedOnLoad(1),false);
 assert.deepEqual(events,[]);
 assert.match(source,/if\(await restoreProcessedOnLoad\(v\)\|\|v!==version\)return;void analyzeOnLoad\(\)/);
});

test("inspection saves persistent crop before generation, and every update uses the stored crop",()=>{
 const source=readFileSync(new URL("../public/src/post-processing-page.js",import.meta.url),"utf8");
 assert.match(source,/a\.edgeTrim=await db\.lockEdgeTrim\(record\.id,a\.edgeTrim\)/);
 assert.match(source,/store\.lockEdgeTrim\(sourceRecord\.id,inspection\?\.edgeTrim\)/);
 assert.match(source,/store\.lockEdgeTrim\(sourceRecord\.id,findEdgeTrim\(/);
 assert.match(source,/renderEnhanced\(source\.samples,source\.sampleRate,selection,\{ambientProfile:latest,edgeTrim:crop/);
});

test("actual 192 kbps MP3 uses adaptive cropped frame count, not original duration",async()=>{
 const rate=32000,s=Float32Array.from({length:rate*8},(_,i)=>.02*Math.sin(i*.7));
 for(let i=rate*3;i<rate*5;i++)s[i]+=.12*Math.sin(i*.1);
 s[rate/5]=.7;s[rate*7]=.8;
 const wav=await renderEnhanced(s,rate,{edgeTrim:true},{ambientDb:-48});
 const artifact=await encodeProcessedMp3(wav,{Encoder});
 assert.equal(artifact.frames,wav.frames);
 assert.equal(artifact.frames/rate,3.7);
 assert.ok(artifact.frames<s.length);
 const parsed=validateMp3Frames(new Uint8Array(await artifact.blob.arrayBuffer()));
 assert.ok(parsed.frameCount*1152/rate<4);
});

test("legacy choices default to the inspection recommendation while manual Off persists",()=>{
 assert.equal(processingChoices({edgeTrim:true}).edgeTrim,true);
 assert.equal(processingChoices({edgeTrim:false}).edgeTrim,false);
 const source=readFileSync(new URL("../public/src/post-processing-page.js",import.meta.url),"utf8");
 assert.match(source,/if\(savedChoices&&\(!Object.hasOwn\(savedChoices,"edgeTrim"\)\|\|resetEdgeRecommendation\)\)choices.edgeTrim=recommendations.edgeTrim.on/);
 assert.match(source,/choices\[option.key\]=!choices\[option.key\];updateOptions\(\);void generateProcessed\(\)/);
});
