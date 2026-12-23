import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {md5Blob} from "../public/src/md5.js";
import {acapelaSnapshot,buildAcapelaZip,syncAcapelaPackage,ACAPELA_FILENAME} from "../public/src/acapela-export.js";
import {readStudioZip} from "../public/src/zip-read.js";
import {recordingManifest} from "../public/src/recording-storage.js";
const row=(id,text)=>({...recordingManifest({id,title:"Story",sampleRate:48000,now:1}),status:"completed",frames:48000,bytes:96000,chunkCount:1,transcription:text,transcriptionState:"complete"});
const id="1".repeat(32),id2="2".repeat(32);
test("MD5 matches standard vectors and multiple streamed blocks",async()=>{
 for(const b of [new Blob([""]),new Blob(["abc"]),new Blob([new Uint8Array(1024*1024+77).fill(37)])]){
  assert.equal(await md5Blob(b),createHash("md5").update(Buffer.from(await b.arrayBuffer())).digest("hex"));
 }
});
function fixture(){
 let rows=[row(id,"Hello."),row(id2,"Goodbye.")],prior=null,active=false,modified=0,writes=0;
 const files=new Map(),folders=new Map();
 const notFound=()=>Object.assign(Error("Missing"),{name:"NotFoundError"});
 const folder={async getFileHandle(name,{create=false}={}){if(!files.has(name)){if(!create)throw notFound();files.set(name,{blob:new Blob(),lastModified:0});}
  return {async getFile(){const f=files.get(name);return Object.assign(f.blob,{lastModified:f.lastModified});},async createWritable(){let blob;return {async write(b){blob=b;},async close(){writes++;files.set(name,{blob,lastModified:++modified});},async abort(){}};}};
 },async removeEntry(name){if(!files.delete(name))throw notFound();}};
 const root={async queryPermission(){return "granted";},async isSameEntry(other){return other===root;},async getDirectoryHandle(name,{create=false}={}){if(!folders.has(name)){if(!create)throw notFound();folders.set(name,folder);}return folders.get(name);}};
 const store={list:async()=>rows,get:async id=>rows.find(r=>r.id===id),captureState:async()=>active?{}:null,getRecordingStatuses:async()=>({}),readChunk:async(id,sequence)=>({recordingId:id,sequence,frames:48000,pcm:new Int16Array(48000).buffer}),getSaveFolder:async()=>root,getAcapelaExport:async()=>prior,setAcapelaExport:async value=>{prior=value;},clearAcapelaExport:async()=>{prior=null;}};
 return {store,files,folders,setRows:r=>rows=r,setActive:v=>active=v,get writes(){return writes;}};
}
test("ZIP contains one original WAV per message with matching MD5 and complete transcript",async()=>{
 const f=fixture(),snapshot=await acapelaSnapshot(f.store),zip=await buildAcapelaZip(f.store,snapshot.records);
 const entries=await readStudioZip(zip),manifest=JSON.parse(await entries.get("MessageBank.json").text());
 assert.equal(entries.size,3);assert.equal(manifest.RecordedMessages.length,2);
 for(const m of manifest.RecordedMessages){
  const wav=entries.get(m.FileName),data=Buffer.from(await wav.arrayBuffer());assert.equal(data.toString("ascii",0,4),"RIFF");assert.equal(m.FileContentMd5,createHash("md5").update(data).digest("hex"));assert.equal(m.Label,m.Transcription.Text);assert.equal(m.Transcription.Verified,false);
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
 f.setActive(true);assert.equal(await syncAcapelaPackage(f.store),"recording");assert.equal(f.writes,2);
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
