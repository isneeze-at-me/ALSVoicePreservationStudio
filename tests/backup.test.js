import test from "node:test";
import assert from "node:assert/strict";
import {zipStore,crc32,sha256} from "../public/src/zip-store.js";
import {planBackup,buildBackupVolume,backupFilename} from "../public/src/backup.js";
import {writeFile} from "node:fs/promises";
const id="0123456789abcdef0123456789abcdef";
const m={id,title:"Voice",status:"completed",sampleRate:48000,channels:1,bitDepth:16,encoding:"pcm-s16le",frames:2,bytes:4,chunkCount:1};
const pcm=new Int16Array([123,-456]).buffer;
function store(){return {captureState:async()=>null,list:async()=>[m],get:async()=>m,readChunk:async()=>({recordingId:id,sequence:0,frames:2,pcm}),getCalibrationTests:async()=>({ambient:{audio:new Blob(["ambient"],{type:"audio/webm;codecs=opus"}),profile:{deviceId:"mic"},capturedAt:123},voice:{capturedAt:123}})};}
test("CRC and SHA standard vectors",async()=>{assert.equal(crc32(new TextEncoder().encode("123456789")),0xcbf43926);assert.equal(await sha256(new Blob(["abc"])),"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");});
test("reject traversal, case collision and size limit",async()=>{for(const entries of [[{path:"../bad",blob:new Blob(["a"])}],[{path:"a",blob:new Blob()},{path:"A",blob:new Blob()}]])await assert.rejects(zipStore(entries));await assert.rejects(zipStore([{path:"a",blob:new Blob(["a"])}],{limit:10}));});
test("original WAV and calibration backup",async()=>{const db=store(),plan=await planBackup(db,{appearance:{size:"large",contrast:"high"}});assert.equal(plan.volumes.length,1);assert.match(backupFilename(plan,0),/\.zip$/);const zip=await buildBackupVolume(db,plan,0);assert.equal(zip.type,"application/zip");if(process.env.ZIP_FIXTURE)await writeFile(process.env.ZIP_FIXTURE,Buffer.from(await zip.arrayBuffer()));});
test("active or changed recordings block backup",async()=>{const db=store();db.captureState=async()=>({live:true});await assert.rejects(planBackup(db),/active/);db.captureState=async()=>null;const plan=await planBackup(db);db.list=async()=>[];await assert.rejects(buildBackupVolume(db,plan,0),/changed/);});
test("missing chunks block backup",async()=>{const db=store();db.readChunk=async()=>null;await assert.rejects(planBackup(db),/chunk/);});
test("large collections are split into independently bounded volumes",async()=>{
 const chunk=new ArrayBuffer(1024*1024),big={...m,chunkCount:80,bytes:80*chunk.byteLength,frames:80*chunk.byteLength/2};
 const db=store();db.list=async()=>[big];db.get=async()=>big;db.readChunk=async(_,sequence)=>({recordingId:id,sequence,frames:chunk.byteLength/2,pcm:chunk});
 const plan=await planBackup(db);assert.equal(plan.volumes.length,2);assert.equal(plan.volumes[0][0].count,2);
 assert.equal(plan.volumes.flat().reduce((n,x)=>n+x.range.bytes,0),big.bytes);
});
