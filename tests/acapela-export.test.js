import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {md5Blob} from "../public/src/md5.js";
import {acapelaSnapshot,buildAcapelaZip,syncAcapelaPackage,ACAPELA_FILENAME,processedMonoWav} from "../public/src/acapela-export.js";
import {readStudioZip} from "../public/src/zip-read.js";
import {encodePreview} from "../public/src/processing-engine.js";
import {recordingManifest} from "../public/src/recording-storage.js";
const row=(id,text)=>({...recordingManifest({id,title:"Story",sampleRate:48000,now:1}),status:"completed",frames:48000,bytes:96000,chunkCount:1,transcription:text,transcriptionState:"complete"});
const id="1".repeat(32),id2="2".repeat(32);
test("MD5 matches standard vectors and multiple streamed blocks",async()=>{
 for(const b of [new Blob([""]),new Blob(["abc"]),new Blob([new Uint8Array(1024*1024+77).fill(37)])]){
  assert.equal(await md5Blob(b),createHash("md5").update(Buffer.from(await b.arrayBuffer())).digest("hex"));
 }
});
function fixture(){
 let rows=[row(id,"Hello."),row(id2,"Goodbye.")],prior=null,active=false,modified=0,writes=0,processed=true,token="one";
 const processedWav=encodePreview(new Float32Array(24000).fill(.5),48000);
 const files=new Map(),folders=new Map();
 const notFound=()=>Object.assign(Error("Missing"),{name:"NotFoundError"});
 const folder={async getFileHandle(name,{create=false}={}){if(!files.has(name)){if(!create)throw notFound();files.set(name,{blob:new Blob(),lastModified:0});}
  return {async getFile(){const f=files.get(name);return Object.assign(f.blob,{lastModified:f.lastModified});},async createWritable(){let blob;return {async write(b){blob=b;},async close(){writes++;files.set(name,{blob,lastModified:++modified});},async abort(){}};}};
 },async removeEntry(name){if(!files.delete(name))throw notFound();}};
 const root={async queryPermission(){return "granted";},async isSameEntry(other){return other===root;},async getDirectoryHandle(name,{create=false}={}){if(!folders.has(name)){if(!create)throw notFound();folders.set(name,folder);}return folders.get(name);}};
 const store={list:async()=>rows,get:async id=>rows.find(r=>r.id===id),captureState:async()=>active?{}:null,getRecordingStatuses:async ids=>Object.fromEntries(ids.map(id=>[id,{processing:{state:processed?"ready":"pending",token}}])),getProcessedWav:async()=>({blob:processedWav,frames:24000,sampleRate:48000,token}),readChunk:async()=>{throw Error("Acapela must not read original audio");},getSaveFolder:async()=>root,getAcapelaExport:async()=>prior,setAcapelaExport:async value=>{prior=value;},clearAcapelaExport:async()=>{prior=null;}};
 return {store,files,folders,setRows:r=>rows=r,setActive:v=>active=v,setProcessed:v=>processed=v,setToken:v=>token=v,get writes(){return writes;}};
}
test("ZIP contains one processed mono WAV per message with matching MD5 and complete transcript",async()=>{
 const f=fixture(),snapshot=await acapelaSnapshot(f.store),zip=await buildAcapelaZip(f.store,snapshot.records);
 const entries=await readStudioZip(zip),manifest=JSON.parse(await entries.get("MessageBank.json").text());
 assert.equal(entries.size,3);assert.equal(manifest.RecordedMessages.length,2);
 for(const m of manifest.RecordedMessages){
  const wav=entries.get(m.FileName),data=Buffer.from(await wav.arrayBuffer());assert.equal(data.toString("ascii",0,4),"RIFF");assert.equal(data.readUInt16LE(22),1);assert.equal(data.readUInt16LE(34),16);assert.equal(data.readUInt32LE(40),48000);assert.equal(data.readInt16LE(44),16384);assert.equal(m.Length,"00:00:00");assert.equal(m.FileContentMd5,createHash("md5").update(data).digest("hex"));assert.equal(m.Label,m.Transcription.Text);assert.equal(m.Transcription.Verified,false);
 }
});
test("automatic Acapela ZIP waits, overwrites same file on edit, skips unchanged and removes stale export when empty",async()=>{
 const f=fixture();
 assert.equal(await syncAcapelaPackage(f.store),"saved");assert.equal(f.writes,1);
 assert.deepEqual([...f.folders.keys()],["Acapela"]);assert.deepEqual([...f.files.keys()],[ACAPELA_FILENAME]);
 assert.equal(await syncAcapelaPackage(f.store),"current");assert.equal(f.writes,1);
 f.setRows([row(id,"Edited."),{...row(id2,""),transcriptionState:"pending"}]);
 assert.equal(await syncAcapelaPackage(f.store),"waiting");assert.equal(f.writes,1);
 f.setRows([row(id,"Edited."),row(id2,"Completed.")]);assert.equal(await syncAcapelaPackage(f.store),"saved");assert.equal(f.writes,2);assert.equal(f.files.size,1);
 f.setProcessed(false);assert.equal(await syncAcapelaPackage(f.store),"waiting");assert.equal(f.writes,2);f.setProcessed(true);f.setToken("two");assert.equal(await syncAcapelaPackage(f.store),"saved");assert.equal(f.writes,3);
 f.setActive(true);assert.equal(await syncAcapelaPackage(f.store),"recording");assert.equal(f.writes,3);
 f.setActive(false);f.setRows([]);assert.equal(await syncAcapelaPackage(f.store),"empty");assert.equal(f.files.size,0);
});

test("Acapela status is visible only while saving and clears when finished",async()=>{
 const f=fixture(),messages=[],onStatus=message=>messages.push(message);
 assert.equal(await syncAcapelaPackage(f.store,{onStatus}),"saved");
 assert.deepEqual(messages,["Saving Acapela ZIP…",""]);
 messages.length=0;
 assert.equal(await syncAcapelaPackage(f.store,{onStatus}),"current");
 f.setRows([row(id,"")]);
 assert.equal(await syncAcapelaPackage(f.store,{onStatus}),"waiting");
 assert.deepEqual(messages,[]);
});


test("existing processed MP3 is decoded to 16-bit mono and never uses original audio",async()=>{
 const channels=[new Float32Array([.6,.4,.2,0]),new Float32Array([.2,.4,.6,0])];let decoded=false;
 const mp3={token:"current",blob:new Blob(["processed"],{type:"audio/mpeg"}),sampleRate:48000,frames:3};
 const store={getProcessedWav:async()=>null,getProcessedAudio:async()=>mp3};
 const result=await processedMonoWav(store,{id,processingToken:"current"},{decode:async(blob,rate)=>{assert.equal(blob,mp3.blob);assert.equal(rate,48000);decoded=true;return {sampleRate:rate,length:4,numberOfChannels:2,getChannelData:ch=>channels[ch]};}});
 assert.ok(decoded);assert.equal(result.frames,3);
 const data=Buffer.from(await result.blob.arrayBuffer());assert.equal(data.readUInt16LE(22),1);assert.equal(data.readUInt16LE(34),16);assert.equal(data.readUInt32LE(40),6);assert.ok(Math.abs(data.readInt16LE(44)-13107)<=1);
 await assert.rejects(processedMonoWav(store,{id,processingToken:"stale"}),/Current processed audio/);
});

test("categories export as named tags and category-only edits replace the ZIP",async()=>{
 const f=fixture();
 f.setRows([{...row(id,"Hello."),categories:["Family","Greetings"]},row(id2,"Goodbye.")]);
 assert.equal(await syncAcapelaPackage(f.store),"saved");
 let zip=await readStudioZip(f.files.get(ACAPELA_FILENAME).blob),messages=JSON.parse(await zip.get("MessageBank.json").text()).RecordedMessages;
 assert.deepEqual(messages[0].Tags,[{Name:"Family"},{Name:"Greetings"}]);assert.deepEqual(messages[1].Tags,[]);
 f.setRows([{...row(id,"Hello."),categories:["Meals"]},row(id2,"Goodbye.")]);
 assert.equal(await syncAcapelaPackage(f.store),"saved");assert.equal(f.files.size,1);
 zip=await readStudioZip(f.files.get(ACAPELA_FILENAME).blob);messages=JSON.parse(await zip.get("MessageBank.json").text()).RecordedMessages;
 assert.deepEqual(messages[0].Tags,[{Name:"Meals"}]);
});
