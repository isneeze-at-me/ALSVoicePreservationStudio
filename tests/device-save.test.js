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
function fakeFolder(name="Voice",permission="granted"){
 const files=new Map();let requests=0;
 const folder={name,kind:"directory",queryPermission:async()=>permission,requestPermission:async()=>{requests++;return permission;},
  getFileHandle:async(name,options)=>{if(!files.has(name)){if(!options?.create)throw Object.assign(Error("Missing"),{name:"NotFoundError"});files.set(name,new Blob([]));}
   return {getFile:async()=>files.get(name),createWritable:async()=>{let pending;return {write:async b=>{pending=b;},close:async()=>{files.set(name,pending);},abort:async()=>{}};}};
  }};
 return {folder,files,requests:()=>requests};
}
test("first Save selects a folder and writes verified audio; later saves reuse it",async()=>{
 const testFolder=fakeFolder();let saved=null,picks=0;
 const db={getSaveFolder:async()=>saved,setSaveFolder:async h=>{saved=h;}};
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>{picks++;return testFolder.folder;}};
 const folder=createFolderSaver(()=>db,env);await folder.load();
 const blob=new Blob(["original voice"]);
 assert.equal(await saveToDevice(folder,blob,"voice.wav",env),"verified");assert.equal(saved,testFolder.folder);assert.equal(picks,1);
 assert.equal(await saveToDevice(folder,blob,"voice.wav",env),"verified");assert.equal(picks,1);assert.equal(testFolder.files.size,2);
 for(const file of testFolder.files.values())assert.equal(await file.text(),"original voice");
 const reloaded=createFolderSaver(()=>db,env);await reloaded.load();
 assert.equal(await saveToDevice(reloaded,blob,"voice.wav",env),"verified");assert.equal(picks,1);assert.equal(testFolder.files.size,3);
});
test("denied remembered folder prompts for replacement and saves without another Save action",async()=>{
 const old=fakeFolder("Old","denied"),selected=fakeFolder("New");let saved=old.folder,picks=0;
 const db={getSaveFolder:async()=>saved,setSaveFolder:async h=>{saved=h;}};
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>{picks++;return selected.folder;}};
 const folder=createFolderSaver(()=>db,env);await folder.load();
 assert.equal(await saveToDevice(folder,new Blob(["voice"]),"voice.wav",env),"verified");
 assert.equal(picks,1);assert.equal(saved,selected.folder);assert.equal(old.files.size,0);assert.equal(selected.files.size,1);
});
test("cancelling location selection writes nothing and next Save can retry",async()=>{
 const selected=fakeFolder();let saved=null,picks=0;
 const env={crypto:globalThis.crypto,showDirectoryPicker:async()=>{if(++picks===1)throw Object.assign(Error(),{name:"AbortError"});return selected.folder;}};
 const folder=createFolderSaver(()=>({getSaveFolder:async()=>saved,setSaveFolder:async h=>{saved=h;}}),env);await folder.load();
 assert.equal(await saveToDevice(folder,new Blob(["voice"]),"voice.wav",env),"cancelled");assert.equal(saved,null);assert.equal(selected.files.size,0);
 assert.equal(await saveToDevice(folder,new Blob(["voice"]),"voice.wav",env),"verified");assert.equal(selected.files.size,1);
});
test("same Save selects a file on file-picker-only browsers or leaves native save unverified",async()=>{
 let file=new Blob([]),options;const env={showSaveFilePicker:async o=>{options=o;return {getFile:async()=>file,createWritable:async()=>({write:async b=>{file=b;},close:async()=>{}})};}};
 const folder=createFolderSaver(()=>null,env);
 assert.equal(canVerifySave(folder,env),true);assert.equal(await saveToDevice(folder,new Blob(["zip"]),"voice.zip",env),"verified");assert.equal(options.suggestedName,"voice.zip");assert.deepEqual(options.types[0].accept,{"application/zip":[".zip"]});
 assert.equal(canVerifySave(createFolderSaver(()=>null,{}),{}),false);
 assert.equal(await saveToDevice(createFolderSaver(()=>null,{}),new Blob(["voice"]),"voice.wav",{}),"unsupported");
});
