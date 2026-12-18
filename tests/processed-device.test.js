import test from "node:test";
import assert from "node:assert/strict";
import {saveProcessedDevice,deleteProcessedDevice} from "../public/src/processed-device.js";
const missing=()=>Object.assign(Error("Missing"),{name:"NotFoundError"});
function fixture(){
 const files=new Map();
 const folder={queryPermission:async()=>"granted",getFileHandle:async(name,options)=>{
  if(!files.has(name)){if(!options?.create)throw missing();files.set(name,new Blob());}
  return {name,getFile:async()=>{if(!files.has(name))throw missing();return files.get(name);},createWritable:async()=>({write:async blob=>files.set(name,blob),close:async()=>{}})};
 },removeEntry:async name=>files.delete(name)};
 return {folder,files,folderSaver:{supported:true,ensureFolder:async()=>folder}};
}
test("one verified MP3 is replaced in place and removed without affecting WAVs",async()=>{
 const f=fixture();f.files.set("Story.wav",new Blob(["original"]));
 const first=await saveProcessedDevice({folderSaver:f.folderSaver,filename:"Story.mp3",artifact:{blob:new Blob(["first"],{type:"audio/mpeg"})}});
 const second=await saveProcessedDevice({prior:first,replaceOnly:true,artifact:{blob:new Blob(["new"],{type:"audio/mpeg"})}});
 assert.equal(f.files.size,2);assert.equal(await f.files.get("Story.mp3").text(),"new");assert.notEqual(first.sha256,second.sha256);
 await deleteProcessedDevice(second);assert.equal(f.files.size,1);assert.equal(await f.files.get("Story.wav").text(),"original");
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
