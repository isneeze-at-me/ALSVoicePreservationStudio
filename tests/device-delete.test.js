import test from "node:test";
import assert from "node:assert/strict";
import {deleteDeviceWavs,legacyWavMatches} from "../public/src/device-delete.js";
import {verifiedWavState} from "../public/src/recording-status.js";
import {buildOriginalWav} from "../public/src/wav-export.js";
const record={id:"4c33bcda"+"1".repeat(24),title:"My story",status:"completed",channels:1,bitDepth:16,encoding:"pcm-s16le",sampleRate:48000,frames:2,bytes:4,chunkCount:1};
const store={get:async()=>record,readChunk:async()=>({recordingId:record.id,sequence:0,frames:2,pcm:new Uint16Array([1,2]).buffer})};
const wav=(await buildOriginalWav(store,record.id)).blob;
const notFound=()=>Object.assign(Error("Missing"),{name:"NotFoundError"});
function mockFolder(entries){
 const map=new Map(entries),removed=[];
 const folder={async *keys(){yield* map.keys();},queryPermission:async()=>"granted",getFileHandle:async name=>{if(!map.has(name))throw notFound();return {getFile:async()=>{if(!map.has(name))throw notFound();return map.get(name);}};},removeEntry:async name=>{if(!map.delete(name))throw notFound();removed.push(name);}};
 return {folder,map,removed,folderSaver:{supported:true,ensureFolder:async()=>folder}};
}
test("deleting a tracked WAV removes just its file in the original folder, even after title or save folder changes",async()=>{
 const old=mockFolder([["My story_copy_1.wav",wav],["My story_copy_2.wav",wav],["backup.zip",wav]]),next=mockFolder([["My story_copy_1.wav",wav]]);
 const copy=verifiedWavState(record,null,0,1,1,{filename:"My story_copy_1.wav",folder:old.folder});
 assert.equal(await deleteDeviceWavs({store,record:{...record,title:"Renamed"},copy,folderSaver:next.folderSaver}),1);
 assert.deepEqual(old.removed,["My story_copy_1.wav"]);assert.equal(next.map.size,1);assert.equal(old.map.size,2);
});
test("legacy duplicate uses exact recorded filename, and original uses ID-based naming",async()=>{
 const original="My story_4c33bcda_"+"a".repeat(24)+".wav",duplicate="My story_copy_1.wav";
 const f=mockFolder([[original,wav],[duplicate,wav],["My story_copy_2.wav",wav]]);
 assert.equal(legacyWavMatches(original,record),true);assert.equal(legacyWavMatches("My story_4c33bcda_copy_"+"a".repeat(24)+".wav",record),false);
 const copy=verifiedWavState(record,null,0,1);
 await deleteDeviceWavs({store,record,copy:{...copy,filename:duplicate},folderSaver:f.folderSaver});
 assert.deepEqual(f.removed,[duplicate]);
 await deleteDeviceWavs({store,record,copy,folderSaver:f.folderSaver});
 assert.deepEqual(f.removed,[duplicate,original]);assert.equal(f.map.size,1);
});
test("changed, ambiguous, or inaccessible files are not removed",async()=>{
 const name="My story_copy_1.wav",f=mockFolder([[name,new Blob(["Different audio"])]]);
 const copy=verifiedWavState(record,null,0,1,1,{filename:name,folder:f.folder});
 await assert.rejects(deleteDeviceWavs({store,record,copy,folderSaver:f.folderSaver}),/changed/);assert.equal(f.removed.length,0);
 const legacy=mockFolder([["My story_4c33bcda.wav",wav],["My story_4c33bcda_"+"a".repeat(24)+".wav",wav]]);
 await assert.rejects(deleteDeviceWavs({store,record,copy:verifiedWavState(record,null,0,1),folderSaver:legacy.folderSaver}),/could not be located/);
 assert.equal(legacy.removed.length,0);
 await assert.rejects(deleteDeviceWavs({store,record,copy:verifiedWavState(record,null,0,1),folderSaver:{supported:false}}),/kept/);
});
test("missing tracked files are safe to retry; denied file access keeps the recording",async()=>{
 const f=mockFolder([]),copy=verifiedWavState(record,null,0,1,1,{filename:"My story.wav",folder:f.folder});
 assert.equal(await deleteDeviceWavs({store,record,copy,folderSaver:f.folderSaver}),0);
 f.folder.queryPermission=async()=>"denied";f.folder.requestPermission=async()=>"denied";
 await assert.rejects(deleteDeviceWavs({store,record,copy,folderSaver:f.folderSaver}),/kept/);
 assert.equal(await deleteDeviceWavs({store,record,copy:null,folderSaver:f.folderSaver}),0);
});
