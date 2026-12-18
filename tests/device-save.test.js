import test from "node:test";
import assert from "node:assert/strict";
import {canPickFile,verifySavedBlob,writeVerifiedFile,savePreparedWav} from "../public/src/device-save.js";
test("verify exact file contents, not only size",async()=>{
 const blob=new Blob([Uint8Array.of(1,2,3)]);
 assert.equal(await verifySavedBlob({getFile:async()=>blob},blob),true);
 await assert.rejects(verifySavedBlob({getFile:async()=>new Blob([Uint8Array.of(1,2,4)])},blob),/contents/);
 await assert.rejects(verifySavedBlob({getFile:async()=>new Blob([])},blob),/size/);
});
test("write closes before verification",async()=>{
 const blob=new Blob(["test"]);let written,closed=false;
 const handle={createWritable:async()=>({write:async b=>{written=b;},close:async()=>{closed=true;}}),getFile:async()=>{assert.equal(closed,true);return written;}};
 assert.equal(await writeVerifiedFile(handle,blob),"verified");
});
test("unsupported and cancelled picker do not report saved",async()=>{
 const blob=new Blob(["test"]);assert.equal(canPickFile({}),false);
 assert.equal(await savePreparedWav(blob,"test.wav",{}),"unsupported");
 assert.equal(await savePreparedWav(blob,"test.wav",{showSaveFilePicker:async()=>{throw Object.assign(Error(),{name:"AbortError"});}}),"cancelled");
});


import {createFolderSaver,canVerifySave,saveToDevice} from "../public/src/device-save.js";
async function original(root){await root.folder.getDirectoryHandle("Original",{create:true});return root.children.get("Original");}
function fakeFolder(name="Voice",permission="granted"){
 const files=new Map(),children=new Map();let requests=0;
 const folder={name,kind:"directory",async *keys(){yield* files.keys();},queryPermission:async()=>permission,requestPermission:async()=>{requests++;return permission;},
  getDirectoryHandle:async(name,options)=>{if(!children.has(name)){if(!options?.create)throw Object.assign(Error("Missing"),{name:"NotFoundError"});children.set(name,fakeFolder(name,permission));}return children.get(name).folder;},
  getFileHandle:async(name,options)=>{if(!files.has(name)){if(!options?.create)throw Object.assign(Error("Missing"),{name:"NotFoundError"});files.set(name,new Blob([]));}
   return {getFile:async()=>files.get(name),createWritable:async()=>{let pending;return {write:async b=>{pending=b;},close:async()=>{files.set(name,pending);},abort:async()=>{}};}};
  }};
 return {folder,files,children,requests:()=>requests};
}
test("first Save selects a folder and writes verified audio; later saves reuse it",async()=>{
 const testFolder=fakeFolder();let saved=null,picks=0;
 const db={getSaveFolder:async()=>saved,setSaveFolder:async h=>{saved=h;}};
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>{picks++;return testFolder.folder;}};
 const folder=createFolderSaver(()=>db,env);await folder.load();
 const blob=new Blob(["original voice"]);
 assert.equal(await saveToDevice(folder,blob,"voice.wav",env),"verified");assert.equal(saved,testFolder.folder);assert.equal(picks,1);
 assert.equal(await saveToDevice(folder,blob,"voice.wav",env),"verified");assert.equal(picks,1);assert.equal(testFolder.children.get("Original").files.size,2);
 for(const file of testFolder.children.get("Original").files.values())assert.equal(await file.text(),"original voice");
 const reloaded=createFolderSaver(()=>db,env);await reloaded.load();
 assert.equal(await saveToDevice(reloaded,blob,"voice.wav",env),"verified");assert.equal(picks,1);assert.equal(testFolder.children.get("Original").files.size,3);
});
test("denied remembered folder prompts for replacement and saves without another Save action",async()=>{
 const old=fakeFolder("Old","denied"),selected=fakeFolder("New");const selectedOriginal=await original(selected);let saved=old.folder,picks=0;
 const db={getSaveFolder:async()=>saved,setSaveFolder:async h=>{saved=h;}};
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>{picks++;return selected.folder;}};
 const folder=createFolderSaver(()=>db,env);await folder.load();
 assert.equal(await saveToDevice(folder,new Blob(["voice"]),"voice.wav",env),"verified");
 assert.equal(picks,1);assert.equal(saved,selected.folder);assert.equal(old.files.size,0);assert.equal(selectedOriginal.files.size,1);
});
test("cancelling location selection writes nothing and next Save can retry",async()=>{
 const selected=fakeFolder();const selectedOriginal=await original(selected);let saved=null,picks=0;
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>{if(++picks===1)throw Object.assign(Error(),{name:"AbortError"});return selected.folder;}};
 const folder=createFolderSaver(()=>({getSaveFolder:async()=>saved,setSaveFolder:async h=>{saved=h;}}),env);await folder.load();
 assert.equal(await saveToDevice(folder,new Blob(["voice"]),"voice.wav",env),"cancelled");assert.equal(saved,null);assert.equal(selectedOriginal.files.size,0);
 assert.equal(await saveToDevice(folder,new Blob(["voice"]),"voice.wav",env),"verified");assert.equal(selectedOriginal.files.size,1);
});
test("same Save selects a file on file-picker-only browsers or leaves native save unverified",async()=>{
 let file=new Blob([]),options;const env={showSaveFilePicker:async o=>{options=o;return {getFile:async()=>file,createWritable:async()=>({write:async b=>{file=b;},close:async()=>{}})};}};
 const folder=createFolderSaver(()=>null,env);
 assert.equal(canVerifySave(folder,env),true);assert.equal(await saveToDevice(folder,new Blob(["zip"]),"voice.zip",env),"verified");assert.equal(options.suggestedName,"voice.zip");assert.deepEqual(options.types[0].accept,{"application/zip":[".zip"]});
 assert.equal(canVerifySave(createFolderSaver(()=>null,{}),{}),false);
 assert.equal(await saveToDevice(createFolderSaver(()=>null,{}),new Blob(["voice"]),"voice.wav",{}),"unsupported");
});

import {saveRecordingWav,confirmNativeWav,existingWavFile,wavCopyBase} from "../public/src/device-save.js";
test("repeat WAV checks for a previously saved copy, confirms and creates exactly one separate record",async()=>{
 const selected=fakeFolder();const selectedOriginal=await original(selected);let known=null,confirmed=false,questions=0,duplicates=[],originals=0,originalFile=null,duplicateFile=null;
 const store={getSaveFolder:async()=>selected.folder,getRecordingStatuses:async()=>({source:known}),recordVerifiedWav:async(id,start,end,file)=>{originalFile=file;originals++;known={ranges:[[start,end]]};return known;},addVerifiedWavCopy:async(id,start,end,filename,file)=>{duplicateFile=file;duplicates.push({id,start,end,filename});return {id:"copy"};}};
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>selected.folder,confirm:()=>{questions++;return confirmed;}};
 const folder=createFolderSaver(()=>store,env);await folder.load();
 const args={folder,blob:new Blob(["voice"]),filename:"voice.wav",store,range:{id:"source",startChunk:0,endChunk:2},env};
 const first=await saveRecordingWav(args);assert.equal(first.result,"verified");assert.equal(first.filename,"voice.wav");assert.equal(await selectedOriginal.files.get("voice.wav").text(),"voice");assert.equal(questions,0);assert.equal(originals,1);assert.equal(selectedOriginal.files.size,1);
 assert.equal((await saveRecordingWav(args)).result,"cancelled");assert.equal(questions,1);assert.equal(selectedOriginal.files.size,1);assert.equal(duplicates.length,0);
 confirmed=true;const outcome=await saveRecordingWav(args);assert.equal(outcome.result,"verified");assert.equal(outcome.duplicate,true);assert.equal(questions,2);assert.equal(selectedOriginal.files.size,2);assert.equal(duplicates.length,1);assert.equal(originals,1);
 assert.deepEqual(duplicates[0],{id:"source",start:0,end:2,filename:outcome.filename});assert.equal(await selectedOriginal.files.get(outcome.filename).text(),"voice");
 assert.equal(outcome.filename,"voice_copy_1.wav");assert.equal(duplicateFile.filename,outcome.filename);assert.equal(duplicateFile.folder,selectedOriginal.folder);assert.equal(originalFile.folder,selectedOriginal.folder);
 const second=await saveRecordingWav(args);assert.equal(second.filename,"voice_copy_2.wav");assert.equal(duplicates.length,2);
 assert.equal(await selectedOriginal.files.get(outcome.filename).text(),"voice");

});
test("existing exact or legacy WAV filename triggers confirmation even with no local save history",async()=>{
 const selected=fakeFolder();const selectedOriginal=await original(selected);selectedOriginal.files.set("voice_"+"a".repeat(24)+".wav",new Blob(["old"]));
 assert.equal(await existingWavFile(selectedOriginal.folder,"voice.wav"),true);
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>selected.folder,confirm:()=>false};
 const store={getSaveFolder:async()=>selected.folder,getRecordingStatuses:async()=>({}),recordVerifiedWav:async()=>assert.fail("must not save"),addVerifiedWavCopy:async()=>assert.fail("must not duplicate")};
 const folder=createFolderSaver(()=>store,env);await folder.load();
 const outcome=await saveRecordingWav({folder,blob:new Blob(["new"]),filename:"voice.wav",store,range:{id:"source",startChunk:0,endChunk:1},env});
 assert.equal(outcome.result,"cancelled");assert.equal(selectedOriginal.files.size,1);assert.equal(await selectedOriginal.files.values().next().value.text(),"old");
});
test("confirmed extra file is not indexed until verified, and metadata errors remain truthful",async()=>{
 const selected=fakeFolder();const selectedOriginal=await original(selected);let added=0;
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>selected.folder,confirm:()=>true};
 const store={getSaveFolder:async()=>selected.folder,getRecordingStatuses:async()=>({source:{ranges:[[0,1]]}}),addVerifiedWavCopy:async()=>{added++;throw Error("quota");}};
 const folder=createFolderSaver(()=>store,env);await folder.load();
 const result=await saveRecordingWav({folder,blob:new Blob(["voice"]),filename:"voice.wav",store,range:{id:"source",startChunk:0,endChunk:1},env});
 assert.equal(result.result,"verified");assert.equal(result.statusWarning,true);assert.equal(added,1);assert.equal(selectedOriginal.files.size,1);
});
test("native repeat request asks first and does not claim verified files",()=>{
 const requested=new Set(),range={id:"source",startChunk:0,endChunk:1};let asked=0;
 const env={confirm:()=>{asked++;return false;}};
 assert.equal(confirmNativeWav(null,range,requested,env),true);assert.equal(asked,0);
 assert.equal(confirmNativeWav(null,range,requested,env),false);assert.equal(asked,1);
});

test("copy filename omits generated IDs and normalizes copies while preserving part numbers",()=>{
 assert.equal(wavCopyBase("My story_4c33bcda.wav","4c33bcda-123"),"My story");
 assert.equal(wavCopyBase("My story_copy_1_4c33bcda.wav","4c33bcda-123"),"My story");
 assert.equal(wavCopyBase("My story_4c33bcda_copy_"+"b".repeat(24)+"_aabbccdd.wav","aabbccdd-123"),"My story");
 assert.equal(wavCopyBase("My story_4c33bcda_part_2.wav","4c33bcda-123"),"My story_part_2");
});
test("numbered WAV copies already on the device are detected and never overwritten",async()=>{
 const selected=fakeFolder(),selectedOriginal=await original(selected),id="4c33bcda-123";
 selectedOriginal.files.set("My story_copy_1.wav",new Blob(["existing audio"]));
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>selected.folder,confirm:()=>true};
 const store={getSaveFolder:async()=>selected.folder,getRecordingStatuses:async()=>({}),addVerifiedWavCopy:async()=>({id:"new"})};
 const folder=createFolderSaver(()=>store,env);await folder.load();
 const outcome=await saveRecordingWav({folder,blob:new Blob(["voice"]),filename:"My story.wav",store,range:{id,startChunk:0,endChunk:1},env});
 assert.equal(outcome.duplicate,true);assert.equal(outcome.filename,"My story_copy_2.wav");
 assert.equal(await selectedOriginal.files.get("My story_copy_1.wav").text(),"existing audio");
 assert.equal(await selectedOriginal.files.get(outcome.filename).text(),"voice");
});
test("file-picker-only duplicate saves suggest a clean name, and index the actual chosen filename",async()=>{
 let file=new Blob([]),suggested,added;const id="aabbccdd-123";
 const env={confirm:()=>true,showSaveFilePicker:async options=>{suggested=options.suggestedName;return {name:"My story_copy_2.wav",getFile:async()=>file,createWritable:async()=>({write:async b=>{file=b;},close:async()=>{}})};}};
 const store={addVerifiedWavCopy:async (...args)=>{added=args;return {id:"new"};}};
 const outcome=await saveRecordingWav({folder:{supported:false},blob:new Blob(["voice"]),filename:"My story.wav",store,range:{id,startChunk:0,endChunk:1},copy:{ranges:[[0,1]]},env});
 assert.equal(suggested,"My story_copy_1.wav");assert.equal(outcome.filename,"My story_copy_2.wav");assert.equal(added[3],outcome.filename);
});

test("clean device name still detects legacy ID-based original in the same folder",async()=>{
 const selected=fakeFolder(),selectedOriginal=await original(selected),id="4c33bcda"+"a".repeat(24);
 selectedOriginal.files.set("Old title_4c33bcda_"+"c".repeat(24)+".wav",new Blob(["old"]));
 assert.equal(await existingWavFile(selectedOriginal.folder,"Renamed title.wav",id),true);
 assert.equal(await existingWavFile(selectedOriginal.folder,"Renamed title.wav","aabbccdd"+"a".repeat(24)),false);
});

test("WAVs and MP3s use separate subfolders while ZIPs stay in the selected root",async()=>{
 const root=fakeFolder(),env={crypto:globalThis.crypto,showDirectoryPicker:async()=>root.folder};
 const saver=createFolderSaver(()=>null,env),blob=new Blob(["audio"]);
 assert.equal(await saver.save(blob,"voice.wav"),"verified");
 assert.equal(await saver.save(blob,"voice.mp3"),"verified");
 assert.equal(await saver.save(blob,"backup.zip"),"verified");
 assert.equal(root.files.size,1);assert.ok([...root.files.keys()][0].endsWith(".zip"));
 assert.ok([...root.children.get("Original").files.keys()][0].endsWith(".wav"));
 assert.ok([...root.children.get("Processed").files.keys()][0].endsWith(".mp3"));
});
