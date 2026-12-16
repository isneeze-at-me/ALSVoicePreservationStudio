import test from "node:test";import assert from "node:assert/strict";import {latestSavedRecording,createLastPlayback} from "../public/src/last-playback.js";
test("latest finalized nonempty recording selected, not newest draft",()=>{const a={id:"a",status:"completed",frames:1,createdAt:1,updatedAt:8};assert.equal(latestSavedRecording([a,{id:"b",status:"recording",frames:8,updatedAt:9},{id:"c",status:"completed",frames:0,updatedAt:10}]),a);assert.equal(latestSavedRecording([]),null);});
test("playback toggles, ends and revokes URL without modifying original",async()=>{
 const audio=new EventTarget();Object.assign(audio,{pause(){},load(){},removeAttribute(){},play(){return Promise.resolve();},currentTime:0});
 const button=new EventTarget();button.setAttribute=(k,v)=>{button[k]=v;};
 const revoked=[],states=[],progress=[];const p=createLastPlayback({audio,button,onState:s=>states.push(s),onProgress:p=>progress.push(p),urls:{createObjectURL:()=>"blob:test",revokeObjectURL:u=>revoked.push(u)}});
 const m={id:"a",status:"completed",frames:1,bytes:2,chunkCount:1,sampleRate:48000,channels:1,bitDepth:16,encoding:"pcm-s16le",createdAt:1,updatedAt:2};
 p.setAllowed(true);await p.prepare({list:async()=>[m],get:async()=>m,readChunk:async()=>({recordingId:"a",sequence:0,frames:1,pcm:new ArrayBuffer(2)})});
 assert.equal(button["aria-disabled"],"false");button.dispatchEvent(new Event("click"));assert.equal(button.textContent,"Stop Playback");button.dispatchEvent(new Event("click"));assert.equal(button.textContent,"Playback");button.dispatchEvent(new Event("click"));audio.dispatchEvent(new Event("ended"));assert.equal(button.textContent,"Playback");p.clear();assert.deepEqual(revoked,["blob:test"]);assert.deepEqual(states,[true,false,true,false]);assert.ok(progress.length>=2);assert.equal(button["aria-disabled"],"true");
});
