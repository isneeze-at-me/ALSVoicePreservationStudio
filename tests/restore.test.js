import test from "node:test";
import assert from "node:assert/strict";
import {planBackup,buildBackupVolume} from "../public/src/backup.js";
import {inspectBackup,restoreBackup} from "../public/src/restore.js";
import {readStudioZip} from "../public/src/zip-read.js";
import {zipStore} from "../public/src/zip-store.js";
const id="0123456789abcdef0123456789abcdef";
const pcm=new Int16Array([123,-456]).buffer;
const m={id,title:"Voice",schemaVersion:1,status:"completed",createdAt:123,updatedAt:124,sampleRate:48000,gainDb:0,channels:1,bitDepth:16,encoding:"pcm-s16le",frames:2,bytes:4,chunkCount:1,approved:true};
async function fixture(){const db={captureState:async()=>null,list:async()=>[m],get:async()=>m,readChunk:async()=>({recordingId:id,sequence:0,frames:2,pcm}),getCalibrationTests:async()=>({ambient:null,voice:null})};return buildBackupVolume(db,await planBackup(db),0);}
test("round trip verifies actual PCM and metadata",async()=>{const zip=await fixture(),plan=await inspectBackup([zip]);assert.equal(plan.records[0].m.title,"Voice");let imported=[];const db={beginRestore:async()=>({owner:"x",ids:[id],skipped:[]}),appendRestore:async(_,id,seq,bytes)=>imported.push({id,seq,bytes}),finishRestore:async()=>({imported:1}),cancelRestore:async()=>assert.fail("Unexpected cleanup")};assert.equal((await restoreBackup(db,plan)).imported,1);assert.deepEqual(new Int16Array(imported[0].bytes),new Int16Array(pcm));});
test("corrupt archive and duplicate volume rejected",async()=>{const zip=await fixture(),bytes=new Uint8Array(await zip.arrayBuffer());bytes[50]^=1;await assert.rejects(inspectBackup([new Blob([bytes])]));await assert.rejects(inspectBackup([zip,zip]),/one copy/);});
test("payload tampering with valid CRC fails SHA verification",async()=>{const zip=await fixture(),entries=await readStudioZip(zip);entries.set("README.txt",new Blob(["tampered"]));await assert.rejects(inspectBackup([await zipStore([...entries].map(([path,blob])=>({path,blob})))]));});
test("existing ID skipped; staged write failure cancels",async()=>{const plan=await inspectBackup([await fixture()]);const db={beginRestore:async()=>({owner:"x",ids:[],skipped:[id]}),appendRestore:async()=>assert.fail("Existing audio must not change"),finishRestore:async()=>({imported:0})};assert.deepEqual((await restoreBackup(db,plan)).skipped,[id]);let cancelled=false;db.beginRestore=async()=>({owner:"x",ids:[id],skipped:[]});db.appendRestore=async()=>{throw Error("quota");};db.cancelRestore=async()=>{cancelled=true;};await assert.rejects(restoreBackup(db,plan),/quota/);assert.ok(cancelled);});
test("missing backup part rejected",async()=>{const zip=await fixture(),entries=await readStudioZip(zip);const m=JSON.parse(await entries.get("manifest.json").text());m.volumes=2;entries.set("manifest.json",new Blob([JSON.stringify(m)]));await assert.rejects(inspectBackup([await zipStore([...entries].map(([path,blob])=>({path,blob})))]),/missing/);});


test("accepted ambient override and calibration survive verified ZIP inspection",async()=>{
 const audio=new Blob(["ambient"],{type:"audio/webm"}),ambient={audio,capturedAt:100,profile:{version:1,deviceId:"mic",sampleRate:48000,power:Array(1025).fill(1)},result:{pass:false,uncertain:false,overridden:true,max:-35}},voice={capturedAt:200,ambientCapturedAt:100,deviceId:"mic",sampleRate:48000,calibration:{status:"good",gainDb:0},result:{levels:[-15]}};
 const db={captureState:async()=>null,list:async()=>[m],get:async()=>m,readChunk:async()=>({recordingId:id,sequence:0,frames:2,pcm}),getCalibrationTests:async()=>({ambient,voice})};
 const plan=await inspectBackup([await buildBackupVolume(db,await planBackup(db),0)]);
 assert.equal(plan.calibration.ambient.result.overridden,true);
 assert.equal(await plan.calibration.ambient.audio.text(),"ambient");
 assert.equal(plan.calibration.voice.calibration.gainDb,0);
});
