import test from "node:test";
import assert from "node:assert/strict";
import {createFilenameEditor,browseSavedLocation,canBrowseSavedLocation,savedFileLocation} from "../public/src/recording-card-controls.js";
import {saveFingerprint,isSaveCurrent} from "../public/src/recording-status.js";
function element(tag){
 return {tag,children:[],events:{},attributes:{},hidden:false,disabled:false,append(...children){this.children.push(...children);},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,fn){this.events[k]=fn;},focus(){this.focused=true;},select(){this.selected=true;}};
}
const doc={createElement:element};
const tick=()=>new Promise(r=>setImmediate(r));
test("inline filename editor toggles Edit to Save, persists, and restores heading",async()=>{
 const record={title:"My story"};const saved=[];
 const ui=createFilenameEditor(record,{document:doc,save:async value=>{saved.push(value);record.title=value;return value;}});
 assert.deepEqual(ui.row.children,[ui.heading,ui.input,ui.edit]);assert.equal(ui.heading.textContent,"My story");assert.equal(ui.input.hidden,true);
 ui.edit.events.click();assert.equal(ui.heading.hidden,true);assert.equal(ui.input.hidden,false);assert.equal(ui.edit.textContent,"Save");assert.equal(ui.input.selected,true);
 ui.input.value="New name";ui.edit.events.click();await tick();
 assert.deepEqual(saved,["New name"]);assert.equal(ui.heading.textContent,"New name");assert.equal(ui.heading.hidden,false);assert.equal(ui.input.hidden,true);assert.equal(ui.edit.textContent,"Edit");assert.equal(ui.edit.disabled,false);
 ui.edit.events.click();ui.input.value="Discard";ui.input.events.keydown({key:"Escape",preventDefault(){}});assert.equal(ui.heading.textContent,"New name");assert.equal(ui.input.hidden,true);
});
test("failed or empty filename edits remain editable and do not claim success",async()=>{
 const errors=[],ui=createFilenameEditor({title:"Before"},{document:doc,save:async()=>{throw Error("Storage error");},onError:e=>errors.push(e.message)});
 ui.edit.events.click();ui.input.value=" ";ui.edit.events.click();await tick();assert.equal(errors[0],"Enter a file name.");
 ui.input.value="After";ui.edit.events.click();await tick();assert.deepEqual(errors,["Enter a file name.","Storage error"]);assert.equal(ui.edit.textContent,"Save");assert.equal(ui.input.hidden,false);assert.equal(ui.heading.textContent,"Before");
});
test("Open File Location opens the native file browser in the latest verified directory without modifying it",async()=>{
 const first={name:"Old"},folder={name:"Original"},handle={name:"Story.wav"},copy={files:[{folder:first},{folder,handle}]};let calls=0;
 const env={showOpenFilePicker:async options=>{calls++;assert.equal(options.startIn,folder);assert.equal(options.multiple,false);return [{getFile:()=>assert.fail("Should not read picked files")}];}};
 assert.equal(savedFileLocation(copy),folder);assert.equal(canBrowseSavedLocation(copy,env),true);assert.equal(await browseSavedLocation(copy,env),"closed");assert.equal(calls,1);
 assert.equal(await browseSavedLocation({},env),"unavailable");assert.equal(calls,1);
 assert.equal(await browseSavedLocation(copy,{showOpenFilePicker:async()=>{throw Object.assign(Error(),{name:"AbortError"});}}),"closed");
 assert.equal(await browseSavedLocation({files:[{handle}]},{showDirectoryPicker:async options=>{assert.equal(options.startIn,handle);assert.equal(options.mode,"read");}}),"closed");
});
test("all four edit types independently reactivate Save; pending processing also reactivates",()=>{
 const model={id:"id",title:"Story",transcription:"Hello",transcriptionState:"manual",categories:["Family"],updatedAt:1,chunkCount:1,frames:100};
 const processing={state:"ready",bitrate:192,bytes:100,token:"first"};
 const deviceCopy={chunkCount:1,ranges:[[0,1]],processing,fullSave:saveFingerprint(model,processing)};
 assert.equal(isSaveCurrent({...model,deviceCopy}),true);
 for(const patch of [{title:"Renamed"},{transcription:"New transcription"},{categories:["Meals"]}])assert.equal(isSaveCurrent({...model,...patch,deviceCopy}),false);
 for(const patch of [{token:"new-filter-output"},{state:"pending"},{state:"failed"}])assert.equal(isSaveCurrent({...model,deviceCopy:{...deviceCopy,processing:{...processing,...patch}}}),false);
});
