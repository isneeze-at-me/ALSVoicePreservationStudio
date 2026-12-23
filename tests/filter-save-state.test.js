import test from "node:test";
import assert from "node:assert/strict";
import {completeFilterSave} from "../public/src/filter-save-state.js";
import {isSaveCurrent,saveFingerprint} from "../public/src/recording-status.js";
function fixture(){
 const record={id:"story",title:"Story",frames:100,bytes:200,chunkCount:1,transcription:"Hello",transcriptionState:"manual",categories:["Family"],updatedAt:1};
 const originalFile={getFile:async()=>new Blob([new Uint8Array(244)])},mp3File={};
 const directory=(name,handle)=>({name,getFileHandle:async filename=>{if(filename!==name)throw Object.assign(Error(),{name:"NotFoundError"});return handle;}});
 const original=directory("Story.wav",originalFile),processed=directory("Story.mp3",mp3File);
 const root={name:"root",queryPermission:async()=>"granted",getDirectoryHandle:async name=>name==="Original"?original:processed};
 const old={state:"ready",bitrate:192,bytes:100,token:"old"};
 const copy={chunkCount:1,ranges:[[0,1]],files:[{filename:"Story.wav",startChunk:0,endChunk:1,folder:original,handle:originalFile}],processing:{...old,token:"new"},fullSave:saveFingerprint(record,old)};
 const device={filename:"Story.mp3",folder:processed,handle:mp3File,token:"new"};
 const events=[];
 const store={get:async()=>record,getRecordingStatuses:async()=>({story:copy}),getProcessedDevice:async()=>device,getSaveFolder:async()=>root,
 recordFullSaveIfCurrent:async(id,token,fingerprint)=>{events.push("marker");assert.equal(id,"story");assert.equal(token,"new");copy.fullSave=fingerprint;return true;}};
 const options={env:{},syncWav:async()=>{events.push("wavzip");return "saved";},syncMp3:async()=>{events.push("mp3zip");return "saved";}};
 return {record,copy,device,root,store,events,options,current:()=>isSaveCurrent(record,copy)};
}
test("successful automatic filter save updates both ZIPs and disables library Save",async()=>{
 const f=fixture();assert.equal(f.current(),false);
 assert.equal(await completeFilterSave(f.store,"story","new",f.options),true);assert.equal(f.current(),true);
 assert.deepEqual(f.events,["wavzip","mp3zip","marker"]);
 f.record.transcription="Edit";assert.equal(f.current(),false);
});
test("pending export transcription follows the same saved-state behavior as normal Save",async()=>{
 const f=fixture();f.options.syncWav=async()=>"waiting";f.options.syncMp3=async()=>"waiting";
 assert.equal(await completeFilterSave(f.store,"story","new",f.options),true);assert.equal(f.current(),true);
});
test("never deactivate Save for renamed originals, outdated MP3s, missing permission or failed ZIP exports",async()=>{
 for(const edit of [f=>{f.record.title="New name";},f=>{f.device.token="old";},f=>{f.copy.files=[];},f=>{f.root.queryPermission=async()=>"denied";},f=>{f.options.syncMp3=async()=>"permission";}]){
  const f=fixture();edit(f);assert.equal(await completeFilterSave(f.store,"story","new",f.options),false);assert.equal(f.current(),false);assert.ok(!f.events.includes("marker"));
 }
});
test("edits or a new processing token during ZIP export leave Save active",async()=>{
 for(const edit of [f=>{f.record.categories=["Meals"];},f=>{f.copy.processing.token="next";}]){
  const f=fixture();f.options.syncMp3=async()=>{edit(f);return "saved";};
  assert.equal(await completeFilterSave(f.store,"story","new",f.options),false);assert.equal(f.current(),false);
 }
});
