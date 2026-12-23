import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {finishRecordingSave} from "../public/src/save-all.js";
import {isSaveCurrent} from "../public/src/recording-status.js";
import {readStudioZip} from "../public/src/zip-read.js";
import {validateMp3Frames} from "../public/src/processed-audio.js";
import {md5Blob} from "../public/src/md5.js";
const context=vm.createContext({console});vm.runInContext(readFileSync(new URL("../public/vendor/lamejs/lame.min.js",import.meta.url),"utf8"),context);
globalThis.lamejs=context.lamejs;
test("Save auto-inspects, encodes and writes both package formats; edits make Save dirty",async()=>{
 const id="a".repeat(32),rate=32000,frames=rate*5;
 const pcm=new Int16Array(frames);for(let i=rate*2;i<rate*3;i++)pcm[i]=Math.round(4500*Math.sin(i*.09));
 const m={id,title:"Story",transcription:"Hello",transcriptionState:"manual",categories:["Family"],sampleRate:rate,encoding:"pcm-s16le",channels:1,bitDepth:16,frames,bytes:pcm.byteLength,chunkCount:1,status:"completed",createdAt:1,updatedAt:2};
 const copy={chunkCount:1,ranges:[[0,1]]};let processed=null,artifact=null,wav=null,marker=null,encodes=0;const exports={};
 const folders=new Map();let clock=0;const missing=()=>Object.assign(Error("missing"),{name:"NotFoundError"});
 const root={queryPermission:async()=>"granted",isSameEntry:async other=>root===other,getDirectoryHandle:async(name,{create=false}={})=>{
  if(!folders.has(name)){if(!create)throw missing();const files=new Map();folders.set(name,{files,getFileHandle:async(name,{create=false}={})=>{
   if(!files.has(name)){if(!create)throw missing();files.set(name,new Blob());}
   return {getFile:async()=>files.get(name),createWritable:async()=>({write:async blob=>files.set(name,Object.assign(blob,{lastModified:++clock})),close:async()=>{}})};
  }});}return folders.get(name);
 }};
 const store={get:async()=>m,list:async()=>[m],captureState:async()=>null,getSaveFolder:async()=>root,getAmbientSample:async()=>null,
 getRecordingStatuses:async()=>({[id]:{...copy,processing:processed,fullSave:marker}}),
 readChunk:async()=>({recordingId:id,sequence:0,frames,pcm:pcm.buffer}),
 getProcessedAudio:async()=>artifact,getProcessedWav:async()=>wav,lockEdgeTrim:async(_,trim)=>trim,
 beginProcessing:async(_,token,choices)=>{processed={state:"pending",token,choices};},commitProcessed:async(_,token,a)=>{encodes++;artifact={...a,token};wav={...a.pcmWav,token};processed={...processed,state:"ready",bitrate:a.bitrate,bytes:a.blob.size};return processed;},
 failProcessing:async()=>{},recordProcessedDevice:async()=>{},recordFullSave:async(_,fingerprint)=>{marker=fingerprint;},
 getAcapelaExport:async()=>exports.wav,setAcapelaExport:async a=>exports.wav=a,
 getMessageBankingExport:async()=>exports.mp3,setMessageBankingExport:async a=>exports.mp3=a};
 assert.equal(await finishRecordingSave(store,id),"saved");assert.equal(encodes,1);assert.equal(processed.choices.edgeTrim,true);assert.ok(wav.frames<frames);
 const mp3=folders.get("Eleven_Labs").files.get("Story.mp3");assert.equal(validateMp3Frames(new Uint8Array(await mp3.arrayBuffer())).sampleRate,rate);
 for(const [folder,ext] of [["Acapela","wav"],["Message_Banking","mp3"]]){
  const files=folders.get(folder).files;assert.equal(files.size,1);
  const zip=await readStudioZip(files.values().next().value),message=JSON.parse(await zip.get("MessageBank.json").text()).RecordedMessages[0];
  assert.ok(message.FileName.endsWith("."+ext));assert.equal(message.FileContentMd5,await md5Blob(zip.get(message.FileName)));assert.deepEqual(message.Tags,[{Name:"Family"}]);
  if(ext==="mp3")assert.equal(await md5Blob(zip.get(message.FileName)),await md5Blob(mp3));
 }
 const current=async()=>isSaveCurrent(m,(await store.getRecordingStatuses())[id]);assert.equal(await current(),true);
 m.categories=["Meals"];m.updatedAt++;assert.equal(await current(),false);
 assert.equal(await finishRecordingSave(store,id),"saved");assert.equal(encodes,1);assert.equal(await current(),true);
 assert.equal(folders.get("Eleven_Labs").files.size,1);assert.equal(folders.get("Acapela").files.size,1);assert.equal(folders.get("Message_Banking").files.size,1);
 processed.token="changed";assert.equal(await current(),false);
});

import {ensureProcessed} from "../public/src/save-all.js";
import {profileFromSelection} from "../public/src/processing-engine.js";
test("first Save automatically selects noise reduction when the trial improves the actual recording",async()=>{
 const id="b".repeat(32),rate=32000,frames=rate*5,pcm=new Int16Array(frames);
 let seed=1;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1;};
 const ambient=Float32Array.from({length:rate*2},()=>.014*rand());
 const profile={...profileFromSelection(ambient,rate,0,2),deviceId:"mic"};
 for(let i=0;i<frames;i++)pcm[i]=Math.round(32767*(.014*rand()+(i>=rate&&i<rate*4?.14*Math.sin(i*.08):0)));
 const m={id,title:"Noisy story",sampleRate:rate,microphoneId:"mic",encoding:"pcm-s16le",channels:1,bitDepth:16,frames,bytes:pcm.byteLength,chunkCount:1,status:"completed"};
 let choices,inspection;
 const store={get:async()=>m,getAmbientSample:async()=>({profile,audio:new Blob(["ambient"]),capturedAt:1}),
  getRecordingStatuses:async()=>({}),getProcessedAudio:async()=>null,readChunk:async()=>({recordingId:id,sequence:0,frames,pcm:pcm.buffer}),
  lockEdgeTrim:async(_,trim)=>trim,beginProcessing:async(_,token,selected)=>{choices=selected;},commitProcessed:async(_,token,artifact)=>{inspection=artifact.inspection;return {token};},failProcessing:async()=>{}};
 await ensureProcessed(store,m);
 assert.equal(choices.noise,true);assert.equal(inspection.noiseAssessment.recommended,true);assert.ok(inspection.noiseAssessment.reductionDb>=3);
});

test("first Save automatically selects and applies tested compression on uneven speech",async()=>{
 const id="c".repeat(32),rate=32000,frames=rate*8,pcm=new Int16Array(frames);
 for(let i=rate;i<rate*7;i++){const t=i/rate,amp=t<3||t>=5?.04:.38;pcm[i]=Math.round(32767*amp*Math.sin(i*.06));}
 const m={id,title:"Uneven voice",sampleRate:rate,encoding:"pcm-s16le",channels:1,bitDepth:16,frames,bytes:pcm.byteLength,chunkCount:1,status:"completed"};
 let selected,processed;
 const store={get:async()=>m,getAmbientSample:async()=>null,getRecordingStatuses:async()=>({}),getProcessedAudio:async()=>null,
 readChunk:async()=>({recordingId:id,sequence:0,frames,pcm:pcm.buffer}),lockEdgeTrim:async(_,trim)=>trim,beginProcessing:async(_,token,choices)=>{selected=choices;},
 commitProcessed:async(_,token,artifact)=>{processed=artifact;return {token};},failProcessing:async()=>{}};
 await ensureProcessed(store,m);
 assert.equal(selected.compression,true);assert.ok(processed.inspection.voiceAssessment.compression.improvementDb>=2.5);
 const wav=processed.pcmWav,view=new DataView(await wav.blob.arrayBuffer());
 assert.equal(wav.frames,frames); // exactly one second at both ends is not trimmed
 const rms=(first,last)=>{let e=0;for(let i=first;i<last;i++)e+=(view.getInt16(44+i*2,true)/32768)**2;return Math.sqrt(e/(last-first));};
 const louder=rms(rate*4,rate*4.5),quieter=rms(rate*2,rate*2.5);
 assert.ok(louder<.22);assert.ok(quieter>.025);
});
