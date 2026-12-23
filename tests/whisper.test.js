import test from "node:test";
import assert from "node:assert/strict";
import {whisperCandidates} from "../public/src/whisper-models.js";
import {pcmWindows,resample16k,mergeTranscription} from "../public/src/whisper-audio.js";
import {createTranscriptionQueue} from "../public/src/whisper-queue.js";
test("Whisper uses benchmark model and backend, with conservative fallback",()=>{
 const c=whisperCandidates({getItem:()=>JSON.stringify({model:"small",backend:"webgpu"})});
 assert.deepEqual(c.map(({model,backend})=>[model,backend]),[["small","webgpu"],["base","wasm"],["tiny","wasm"]]);
 assert.ok(c.every(m=>/^[0-9a-f]{40}$/.test(m.revision)));
 assert.equal(whisperCandidates(null)[0].model,"tiny");
});
test("PCM window streaming overlaps and resamples 48k mono without clipping",async()=>{
 const pcm=Int16Array.from({length:18},(_,i)=>i);
 const store={readChunk:async(id,sequence)=>({recordingId:id,sequence,frames:18,pcm:pcm.buffer})};
 const windows=[];for await(const w of pcmWindows(store,{id:"r",sampleRate:4,frames:18,chunkCount:1},{seconds:2,overlapSeconds:1}))windows.push([...w]);
 assert.deepEqual(windows,[[0,1,2,3,4,5,6,7],[4,5,6,7,8,9,10,11],[8,9,10,11,12,13,14,15],[12,13,14,15,16,17]]);
 const audio=resample16k(new Int16Array(48000).fill(16384),48000);assert.equal(audio.length,16000);assert.equal(audio[100],0.5);
 assert.equal(mergeTranscription("I need to rest","to rest now."),"I need to rest now.");
});
function fixture(){
 const record={id:"r",status:"completed",frames:3,chunkCount:1,sampleRate:48000,transcriptionState:"pending",transcription:""};
 let capturing=false,lease=false,terminated=0,started=false,complete=0,resolveAudio;
 const store={list:async()=>[record],claimTranscription:async()=>{if(capturing||lease)return null;lease=true;return {record,owner:"owner"};},readChunk:async()=>({recordingId:"r",sequence:0,frames:3,pcm:new Int16Array(3).buffer}),releaseTranscription:async()=>{lease=false;},transcriptionLease:async()=>lease,finishTranscription:async(_id,_owner,text)=>{complete++;return {...record,transcription:text,transcriptionState:"complete"};}};
 const queue=createTranscriptionQueue({getStore:()=>store,storage:null,canRun:()=>!capturing,makeWorker:()=>{const listeners=new Map();return{addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),terminate:()=>terminated++,postMessage(data){if(data.type==="initialize")queueMicrotask(()=>listeners.get("message")?.({data:{type:"result",candidate:data.candidates[0]}}));else{started=true;resolveAudio=()=>listeners.get("message")?.({data:{type:"result",text:"Test words"}});}}};}});
 return {queue,setCapture:v=>capturing=v,get started(){return started;},get terminated(){return terminated;},get complete(){return complete;},get lease(){return lease;},resolve:()=>resolveAudio()};
}
test("capture preempts Whisper; pending job resumes only after capture ends",async()=>{
 const f=fixture();f.setCapture(true);await f.queue.run();assert.equal(f.started,false);
 f.setCapture(false);void f.queue.run();await new Promise(r=>setImmediate(r));assert.equal(f.started,true);
 await f.queue.pauseForCapture();assert.equal(f.terminated,1);assert.equal(f.complete,0);assert.equal(f.lease,false);
 f.setCapture(true);await f.queue.run();assert.equal(f.complete,0);
 f.setCapture(false);const result=f.queue.resume();await new Promise(r=>setImmediate(r));f.resolve();await result;assert.equal(f.complete,1);
});

test("backfill finds legacy saved and recovered empty transcriptions, reuses model, skips finished/manual/failed jobs",async()=>{
 const row=(id,overrides={})=>({id,frames:3,chunkCount:1,sampleRate:48000,status:"completed",transcription:"",...overrides});
 const records=[row("legacy"),row("pending",{transcriptionState:"pending"}),row("recovered",{status:"interrupted",transcription:undefined}),row("written",{transcription:"Existing text"}),row("manual",{transcriptionState:"manual"}),row("silent",{transcriptionState:"complete"}),row("failed",{transcriptionState:"failed"}),row("active",{status:"recording"}),row("empty",{frames:0})];
 const claims=[],saved=[];let initialized=0,terminated=0;
 const queue=createTranscriptionQueue({storage:null,getStore:()=>store,
  makeWorker:()=>{const listeners=new Map();return {
   addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),terminate:()=>terminated++,
   postMessage(data){if(data.type==="initialize")initialized++;queueMicrotask(()=>listeners.get("message")?.({data:{type:"result",...(data.type==="initialize"?{candidate:data.candidates[0]}:{text:"Recognized text"})}}));}
  };},onRecord:m=>saved.push(m.id)});
 const store={list:async()=>records,claimTranscription:async id=>{claims.push(id);return {owner:id,record:{...records.find(m=>m.id===id),transcriptionState:"pending"}};},
  readChunk:async(id,sequence)=>({recordingId:id,sequence,frames:3,pcm:new Int16Array(3).buffer}),releaseTranscription:async()=>{},
  finishTranscription:async(id,owner,text)=>{const m=records.find(r=>r.id===id);Object.assign(m,{transcription:text,transcriptionState:"complete"});return m;}};
 await queue.run();assert.deepEqual(claims,["legacy","pending","recovered"]);assert.deepEqual(saved,claims);assert.equal(initialized,1);assert.equal(terminated,1);
 await queue.run();assert.equal(initialized,1);assert.equal(claims.length,3);
});
