import test from "node:test";
import assert from "node:assert/strict";
import {libraryPlaybackPlan,loadLibraryPlaybackPart} from "../public/src/library-playback.js";
const rate=8000,record={id:"story",title:"Story",status:"completed",sampleRate:rate,frames:rate*10,bytes:rate*20,chunkCount:1,encoding:"pcm-s16le",channels:1,bitDepth:16};
test("library playback prefers the latest committed MP3, uses its trimmed duration and saved meter, and never opens original chunks",async()=>{
 const processed={token:"latest",blob:new Blob(["MP3"],{type:"audio/mpeg"}),frames:rate*3,sampleRate:rate,levels:{peaks:new Float32Array([.4]),windowFrames:400,sampleRate:rate}};
 const store={getProcessedAudio:async id=>{assert.equal(id,record.id);return processed;},get:()=>assert.fail("must not read original"),readChunk:()=>assert.fail("must not read original")};
 const plan=await libraryPlaybackPlan(store,record);
 assert.equal(plan.kind,"processed");assert.equal(plan.seconds,3);assert.equal(plan.parts.length,1);assert.equal(plan.parts[0].seconds,3);
 const ready=await loadLibraryPlaybackPart(store,record,plan.parts[0],{decode:()=>assert.fail("reuse saved levels")});
 assert.equal(ready.blob,processed.blob);assert.equal(ready.envelope,processed.levels);
});
test("older processed files remain playable with decoded or unavailable meter data",async()=>{
 const processed={blob:new Blob(["MP3"],{type:"audio/mpeg"}),frames:rate*2,sampleRate:rate};
 const store={getProcessedAudio:async()=>processed};
 const {parts}=await libraryPlaybackPlan(store,record);
 const levels={peaks:new Float32Array([.2])};
 const ready=await loadLibraryPlaybackPart(store,record,parts[0],{decode:async blob=>{assert.equal(blob,processed.blob);return levels;}});
 assert.equal(ready.envelope,levels);
 const noMeter=await loadLibraryPlaybackPart(store,record,parts[0],{decode:async()=>{throw Error("decoder not available");}});
 assert.equal(noMeter.blob,processed.blob);assert.equal(noMeter.envelope,null);
});
test("when there is no current processed derivative, use the original WAV and correct duration",async()=>{
 const pcm=new Int16Array(record.frames).fill(8192);
 const store={getProcessedAudio:async()=>null,get:async()=>record,readChunk:async()=>({recordingId:record.id,sequence:0,frames:pcm.length,pcm:pcm.buffer})};
 const plan=await libraryPlaybackPlan(store,record);
 assert.equal(plan.kind,"original");assert.equal(plan.seconds,10);
 const ready=await loadLibraryPlaybackPart(store,record,plan.parts[0]);
 assert.equal(ready.blob.type,"audio/wav");assert.equal(ready.blob.size,record.bytes+44);
 assert.ok(Math.abs(ready.envelope.peaks[0]-.25)<.001);
});
test("cancelled playback cannot start a stale processed or original file",async()=>{
 const c=new AbortController(),store={getProcessedAudio:async()=>{c.abort();return null;}};
 await assert.rejects(libraryPlaybackPlan(store,record,{signal:c.signal}),/cancelled/);
});
