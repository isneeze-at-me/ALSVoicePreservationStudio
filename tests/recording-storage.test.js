import test from "node:test";
import assert from "node:assert/strict";
import {recordingManifest,nextManifest,validateChunk,leaseIsLive,newLocalId,storageEstimate,requestStoragePersistence,openRecordingStore,MAX_CHUNK_BYTES} from "../public/src/recording-storage.js";
const id="a".repeat(32);
test("manifest stores actual PCM format and original separate from gain",()=>{
 const m=recordingManifest({id,sampleRate:44100,gainDb:7,now:1});
 assert.equal(m.sampleRate,44100);assert.equal(m.channels,1);assert.equal(m.bitDepth,16);assert.equal(m.gainDb,7);assert.equal(m.bytes,0);assert.equal(m.status,"recording");
 assert.throws(()=>recordingManifest({id,sampleRate:0}));assert.throws(()=>recordingManifest({id:"bad",sampleRate:48000}));
});
test("chunk counters exact and sequence errors rejected",()=>{
 const m=recordingManifest({id,sampleRate:48000,now:1});
 const updated=nextManifest(m,0,new ArrayBuffer(96000),2);
 assert.equal(updated.frames,48000);assert.equal(updated.bytes,96000);assert.equal(updated.chunkCount,1);assert.equal(m.bytes,0);
 assert.throws(()=>nextManifest(updated,0,new ArrayBuffer(2),3));assert.throws(()=>nextManifest(updated,2,new ArrayBuffer(2),3));
 assert.throws(()=>validateChunk(new ArrayBuffer(3),0));assert.throws(()=>validateChunk(new ArrayBuffer(MAX_CHUNK_BYTES+2),0));
});
test("lease boundary and IDs",()=>{
 assert.equal(leaseIsLive({expiresAt:10},9),true);assert.equal(leaseIsLive({expiresAt:10},10),false);assert.equal(leaseIsLive(null,0),false);
 assert.match(newLocalId({getRandomValues:x=>x.fill(15)}),/^0f{0,1}(0f){15}$/);
});
test("storage estimate and persistence tolerate unsupported or denied APIs",async()=>{
 assert.deepEqual(await storageEstimate({estimate:async()=>({usage:20,quota:100})}),{usage:20,quota:100,available:80});
 assert.equal((await storageEstimate({estimate:async()=>{throw Error()}})).available,null);
 assert.equal(await requestStoragePersistence({persist:async()=>false}),"denied");assert.equal(await requestStoragePersistence({}),"unsupported");
 assert.equal(await requestStoragePersistence({persisted:async()=>true}),"granted");
 await assert.rejects(openRecordingStore({indexedDB:null}),{code:"unsupported"});
});
