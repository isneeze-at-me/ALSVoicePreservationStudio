import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {recordingStatus} from "../public/src/recording-status.js";
const source=readFileSync(new URL("../public/src/library-page.js",import.meta.url),"utf8");
const code=source.slice(source.indexOf("function updateEdit("),source.indexOf("function render(){"));
const node=()=>({dataset:{},children:[],attributes:{},replaceChildren(...children){this.children=children;},append(...children){this.children.push(...children);},setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];}});
const m={id:"story",title:"Story",chunkCount:2};
test("Filters tip is visible for unsaved and partial WAVs, removed for a fully verified copy",()=>{
 const sandbox=vm.createContext({recordingStatus,document:{createTextNode:s=>s,createElement:node}});
 vm.runInContext(code,sandbox);const edit=node();
 sandbox.updateEdit(edit,m);assert.equal(edit.disabled,true);assert.equal(edit.children[1].textContent,"Save file before editing");
 sandbox.updateEdit(edit,{...m,deviceCopy:{chunkCount:2,ranges:[[0,1]]}});assert.equal(edit.disabled,true);
 sandbox.updateEdit(edit,{...m,deviceCopy:{chunkCount:2,ranges:[[0,2]]}});assert.equal(edit.disabled,false);assert.deepEqual(edit.children,["Filters"]);
});
test("single WAV save acquires folder before preparation and automatically invokes the save",async()=>{
 const events=[],link=node(),partBox=node();
 link.click=()=>events.push("save");link.dataset.label="Save";
 const sandbox=vm.createContext({busy:false,closed:false,db:{},downloadVersion:0,downloadLink:null,downloadJob:null,preparedWav:null,preparedRange:null,preparedName:null,downloadUrl:null,nativeFallback:false,fallbackRecordingId:null,
  clearDownload:()=>{},folderSaver:{supported:true,ensureFolder:async()=>{events.push("folder");return {};}},
  ranges:async()=>{events.push("plan");return [{startChunk:0,endChunk:2}];},
  buildOriginalWav:async()=>{events.push("WAV");return {startChunk:0,endChunk:2,blob:new Blob(["voice"])};},deviceWavFilename:()=>"Story.wav",
  status:{},URL:{createObjectURL:()=>"blob:voice"},navigator:{userActivation:{isActive:false}},AbortController});
 vm.runInContext(code,sandbox);await sandbox.prepareDownload(m,link,partBox);
 assert.deepEqual(events,["folder","plan","WAV","save"]);assert.equal(link.download,"Story.wav");assert.equal(sandbox.busy,false);
});
