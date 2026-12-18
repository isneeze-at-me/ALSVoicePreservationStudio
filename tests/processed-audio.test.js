import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {encodeProcessedMp3,validateMp3Frames,processingChoices} from "../public/src/processed-audio.js";
import {encodePreview} from "../public/src/processing-engine.js";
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
 assert.deepEqual(processingChoices({noise:false,compression:true}),{normalize:false,noise:false,silence:false,compression:true});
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
