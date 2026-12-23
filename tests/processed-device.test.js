import test from "node:test";
import assert from "node:assert/strict";
import {saveProcessedDevice,deleteProcessedDevice} from "../public/src/processed-device.js";
const missing=()=>Object.assign(Error("Missing"),{name:"NotFoundError"});
function fixture(){
 const files=new Map(),rootFiles=new Map(),originalFiles=new Map();
 const folder={queryPermission:async()=>"granted",getFileHandle:async(name,options)=>{
  if(!files.has(name)){if(!options?.create)throw missing();files.set(name,new Blob());}
  return {name,getFile:async()=>{if(!files.has(name))throw missing();return files.get(name);},createWritable:async()=>({write:async blob=>files.set(name,blob),close:async()=>{}})};
 },removeEntry:async name=>files.delete(name)};
 const root={queryPermission:async()=>"granted",getDirectoryHandle:async(name,options)=>{assert.equal(name,"Eleven_Labs");assert.equal(options.create,true);return folder;},getFileHandle:()=>assert.fail("MP3 must not access the root")};
 return {folder:root,processedFolder:folder,files,rootFiles,originalFiles,folderSaver:{supported:true,ensureFolder:async()=>root}};
}
test("one verified MP3 is replaced in place and removed without affecting WAVs",async()=>{
 const f=fixture();f.originalFiles.set("Story.wav",new Blob(["original"]));
 const first=await saveProcessedDevice({folderSaver:f.folderSaver,filename:"Story.mp3",artifact:{blob:new Blob(["first"],{type:"audio/mpeg"})}});
 const second=await saveProcessedDevice({prior:first,replaceOnly:true,artifact:{blob:new Blob(["new"],{type:"audio/mpeg"})}});
 assert.equal(f.files.size,1);assert.equal(first.folder,f.processedFolder);assert.equal(await f.files.get("Story.mp3").text(),"new");assert.notEqual(first.sha256,second.sha256);
 await deleteProcessedDevice(second);assert.equal(f.files.size,0);assert.equal(await f.originalFiles.get("Story.wav").text(),"original");assert.equal(f.rootFiles.size,0);
});
test("automatic replacement refuses changed, unrelated or missing device files",async()=>{
 const f=fixture();const first=await saveProcessedDevice({folderSaver:f.folderSaver,filename:"Story.mp3",artifact:{blob:new Blob(["first"])}});
 f.files.set("Story.mp3",new Blob(["unrelated"]));
 await assert.rejects(saveProcessedDevice({prior:first,replaceOnly:true,artifact:{blob:new Blob(["new"])}}),/changed/);
 await assert.rejects(deleteProcessedDevice(first),/changed/);
 await assert.rejects(saveProcessedDevice({folderSaver:f.folderSaver,filename:"Story.mp3",artifact:{blob:new Blob(["new"])}}),/different MP3/);
 f.files.delete("Story.mp3");
 await assert.rejects(saveProcessedDevice({prior:first,replaceOnly:true,artifact:{blob:new Blob(["new"])}}),/missing/);
 assert.equal(f.files.size,0);
});
test("first automatic MP3 uses remembered granted folder without a picker, then regenerates in place",async()=>{
 const f=fixture(),env={showSaveFilePicker:()=>assert.fail("no automatic picker")};
 const file=await saveProcessedDevice({artifact:{blob:new Blob(["first"])},filename:"Story.mp3",automatic:true,rememberedFolder:f.folder,env});
 assert.equal(file.filename,"Story.mp3");assert.equal(await f.files.get("Story.mp3").text(),"first");
 const newer=await saveProcessedDevice({artifact:{blob:new Blob(["current"])},prior:file,automatic:true,env});
 assert.equal(newer.filename,"Story.mp3");assert.equal(f.files.size,1);assert.equal(await f.files.get("Story.mp3").text(),"current");
});
test("automatic first save does not prompt for permission, invent a destination, or overwrite an untracked MP3",async()=>{
 const f=fixture(),env={showSaveFilePicker:()=>assert.fail("no automatic picker")};
 const args={artifact:{blob:new Blob(["audio"])},filename:"Story.mp3",automatic:true,env};
 await assert.rejects(saveProcessedDevice(args),/save folder/);
 f.folder.queryPermission=async()=>"prompt";
 f.folder.requestPermission=()=>assert.fail("no automatic permission prompt");
 await assert.rejects(saveProcessedDevice({...args,rememberedFolder:f.folder}),/save folder/);
 assert.equal(f.files.size,0);
 f.folder.queryPermission=async()=>"granted";f.files.set("Story.mp3",new Blob(["other"]));
 await assert.rejects(saveProcessedDevice({...args,rememberedFolder:f.folder}),/different MP3/);
 assert.equal(await f.files.get("Story.mp3").text(),"other");
});
