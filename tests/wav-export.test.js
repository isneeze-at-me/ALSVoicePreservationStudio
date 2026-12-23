import test from "node:test";import assert from "node:assert/strict";import {wavHeader,buildOriginalWav,planWavParts,wavFilename,deviceWavFilename,deviceRecordingTitle,defaultRecordingTitle,validateWavManifest} from "../public/src/wav-export.js";
const id="abc",pcm=Uint8Array.of(0,128,255,127).buffer;
const manifest={id,status:"completed",sampleRate:44100,channels:1,bitDepth:16,encoding:"pcm-s16le",frames:4,bytes:8,chunkCount:2,gainDb:8};
const store={get:async()=>manifest,readChunk:async(id,sequence)=>({recordingId:id,sequence,frames:2,pcm})};
test("RIFF header uses native sample rate and little endian PCM fields",()=>{const v=new DataView(wavHeader(44100,8));assert.equal(v.getUint32(4,true),44);assert.equal(v.getUint32(24,true),44100);assert.equal(v.getUint32(28,true),88200);assert.equal(v.getUint16(34,true),16);assert.equal(v.getUint32(40,true),8);assert.throws(()=>wavHeader(0,8));assert.throws(()=>wavHeader(48000,3));});
test("original export leaves PCM unchanged even with calibrated gain",async()=>{const w=await buildOriginalWav(store,id);assert.equal(w.blob.size,52);assert.deepEqual([...new Uint8Array(await w.blob.slice(44).arrayBuffer())],[0,128,255,127,0,128,255,127]);assert.equal(w.sampleRate,44100);assert.equal(w.frames,4);});
test("partial exports and part plan",async()=>{assert.deepEqual(await planWavParts(store,id),[{startChunk:0,endChunk:2,bytes:8}]);assert.equal((await buildOriginalWav(store,id,{startChunk:1,endChunk:2})).blob.size,48);});
test("reject missing data, active manifests and cancellation",async()=>{await assert.rejects(buildOriginalWav({...store,readChunk:async()=>null},id));assert.throws(()=>validateWavManifest({...manifest,status:"recording"}));const c=new AbortController();c.abort();await assert.rejects(buildOriginalWav(store,id,{signal:c.signal}));assert.match(wavFilename("../bad",id,2),/^[\w -]+\.wav$/);});


test("device WAV names match library titles without random IDs; multipart remains distinguishable",()=>{
 assert.equal(deviceWavFilename("My favorite vacation"),"My favorite vacation.wav");
 assert.equal(deviceWavFilename("My favorite vacation",2),"My favorite vacation_part_2.wav");
 assert.equal(deviceWavFilename("My favorite vacation_copy_1"),"My favorite vacation_copy_1.wav");
 assert.equal(deviceWavFilename("José's story"),"José's story.wav");
 assert.equal(deviceWavFilename("My story.wav"),"My story.wav");
 assert.equal(deviceRecordingTitle("Recording 12/17/2026, 5:49:30 PM"),"Recording 12-17-2026, 5-49-30 PM");
 assert.equal(deviceWavFilename("CON"),"_CON.wav");
 assert.equal(deviceWavFilename("a/b:c?"),"a-b-c-.wav");
 assert.equal(defaultRecordingTitle(new Date(2026,11,17,18,42,13)),"Recording 2026-12-17 18-42-13");
 assert.ok(new TextEncoder().encode(deviceWavFilename("界".repeat(160))).length<=234);
 assert.ok(wavFilename("My favorite vacation",id).includes(id.slice(0,8)));
});
