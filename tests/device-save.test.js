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
test("repeat WAV overwrites the same file and updates the original record without a duplicate",async()=>{
 const selected=fakeFolder(),target=await original(selected);let verified=0;
 const store={getSaveFolder:async()=>selected.folder,recordVerifiedWav:async()=>{verified++;return {ranges:[[0,2]]};},addVerifiedWavCopy:async()=>assert.fail("must not duplicate")};
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>selected.folder,confirm:()=>assert.fail("must not prompt")};
 const folder=createFolderSaver(()=>store,env);await folder.load();
 const args={folder,filename:"voice.wav",store,range:{id:"source",startChunk:0,endChunk:2},env};
 assert.equal((await saveRecordingWav({...args,blob:new Blob(["first"])})).result,"verified");
 assert.equal((await saveRecordingWav({...args,blob:new Blob(["replacement"])})).result,"verified");
 assert.equal(target.files.size,1);assert.equal(await target.files.get("voice.wav").text(),"replacement");assert.equal(verified,2);
});
test("metadata errors after verified replacement are reported",async()=>{
 const selected=fakeFolder(),target=await original(selected);
 const store={getSaveFolder:async()=>selected.folder,recordVerifiedWav:async()=>{throw Error("quota");}};
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>selected.folder};
 const folder=createFolderSaver(()=>store,env);await folder.load();
 const result=await saveRecordingWav({folder,blob:new Blob(["voice"]),filename:"voice.wav",store,range:{id:"source",startChunk:0,endChunk:1},env});
 assert.equal(result.result,"verified");assert.equal(result.statusWarning,true);assert.equal(target.files.size,1);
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
test("file-picker save overwrites the selected WAV and records the actual filename",async()=>{
 let file=new Blob(["old"]),suggested,verified;
 const env={showSaveFilePicker:async options=>{suggested=options.suggestedName;return {name:"My story.wav",getFile:async()=>file,createWritable:async()=>({write:async b=>{file=b;},close:async()=>{}})};}};
 const store={recordVerifiedWav:async(...args)=>{verified=args;return {};}};
 const outcome=await saveRecordingWav({folder:{supported:false},blob:new Blob(["voice"]),filename:"My story.wav",store,range:{id:"source",startChunk:0,endChunk:1},env});
 assert.equal(suggested,"My story.wav");assert.equal(outcome.result,"verified");assert.equal(await file.text(),"voice");assert.equal(verified[3].filename,"My story.wav");
});
test("clean device name still detects legacy ID-based original in the same folder",async()=>{
 const selected=fakeFolder(),selectedOriginal=await original(selected),id="4c33bcda"+"a".repeat(24);
 selectedOriginal.files.set("Old title_4c33bcda_"+"c".repeat(24)+".wav",new Blob(["old"]));
 assert.equal(await existingWavFile(selectedOriginal.folder,"Renamed title.wav",id),true);
 assert.equal(await existingWavFile(selectedOriginal.folder,"Renamed title.wav","aabbccdd"+"a".repeat(24)),false);
});

test("WAVs, MP3s and ZIP backups use separate subfolders",async()=>{
 const root=fakeFolder(),env={crypto:globalThis.crypto,showDirectoryPicker:async()=>root.folder};
 const saver=createFolderSaver(()=>null,env),blob=new Blob(["audio"]);
 assert.equal(await saver.save(blob,"voice.wav"),"verified");
 assert.equal(await saver.save(blob,"voice.mp3"),"verified");
 assert.equal(await saver.save(blob,"backup.zip"),"verified");
 assert.equal(root.files.size,0);assert.ok([...root.children.get("Backup").files.keys()][0].endsWith(".zip"));
 assert.ok([...root.children.get("Original").files.keys()][0].endsWith(".wav"));
 assert.ok([...root.children.get("Eleven_Labs").files.keys()][0].endsWith(".mp3"));
});
