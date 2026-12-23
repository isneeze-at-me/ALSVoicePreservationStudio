import test from "node:test";
import assert from "node:assert/strict";
import {recordingManifest,editRecordingManifest,MAX_TRANSCRIPTION_LENGTH} from "../public/src/recording-storage.js";
import {createTranscriptionField} from "../public/src/transcription-field.js";
import {planBackup,buildBackupVolume} from "../public/src/backup.js";
import {inspectBackup} from "../public/src/restore.js";
import {readStudioZip} from "../public/src/zip-read.js";
import {zipStore} from "../public/src/zip-store.js";

const id="0123456789abcdef0123456789abcdef";
const original={...recordingManifest({id,title:"Story",sampleRate:48000,now:1}),status:"completed",updatedAt:2,frames:2,bytes:4,chunkCount:1};
test("transcription updates are validated and leave audio, naming, and finalization metadata intact",()=>{
 assert.equal(original.transcription,"");
 const text="Hello <friend>!\nHow are you?";
 const updated=editRecordingManifest(original,{transcription:text});
 assert.deepEqual(updated,{...original,transcription:text,transcriptionState:"manual"});
 assert.equal(editRecordingManifest(updated,{title:"New title"}).transcription,text);
 assert.equal(editRecordingManifest(updated,{transcription:""}).transcription,"");
 assert.throws(()=>editRecordingManifest(original,{transcription:123}));
 assert.throws(()=>editRecordingManifest(original,{transcription:"x".repeat(MAX_TRANSCRIPTION_LENGTH+1)}));
 assert.throws(()=>editRecordingManifest({...original,status:"recording"},{transcription:"hello"}));
 assert.throws(()=>editRecordingManifest(original,{frames:10}));
});
const doc={createElement(tag){return {tag,children:[],attrs:{},events:{},append(...children){this.children.push(...children);},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,v){this.events[k]=v;},focus(){this.focused=true;}};}};
function field(record=original,save=async()=>{},drafts=new Map()){
 const root=createTranscriptionField(record,{doc,save,drafts});
 const [,preview,editor,status]=root.children,[input,controls]=editor.children,[saveButton,cancel]=controls.children;
 return {root,preview,editor,input,saveButton,cancel,status,drafts};
}
test("clicking empty or existing transcription opens a focused multiline editor, save commits plain text",async()=>{
 let value;const f=field(original,async text=>{value=text;});
 assert.equal(f.preview.children[0].textContent,"Click to add transcription");
 assert.equal(f.editor.hidden,true);f.preview.events.click();
 assert.equal(f.input.focused,true);assert.equal(f.editor.hidden,false);
 f.input.value="<img src=x>\nHello";f.input.events.input();
 await f.saveButton.events.click();
 assert.equal(value,"<img src=x>\nHello");assert.equal(f.preview.children[0].textContent,value);
 assert.equal(f.editor.hidden,true);assert.equal(f.drafts.has(id),false);
 assert.equal(f.status.textContent,"Transcription saved.");
});
test("cancel leaves committed text untouched; draft survives rerender and failed writes",async()=>{
 const r={...original,transcription:"Existing"};let writes=0;
 const f=field(r,async()=>{writes++;throw Error("Storage full");});
 f.preview.events.click();f.input.value="new draft";f.input.events.input();
 const rerender=field(r,async()=>{writes++;throw Error("Storage full");},f.drafts);
 assert.equal(rerender.input.value,"new draft");assert.equal(rerender.editor.hidden,false);
 await rerender.saveButton.events.click();assert.equal(writes,1);assert.equal(rerender.status.textContent,"Storage full");
 assert.equal(rerender.input.value,"new draft");assert.equal(rerender.editor.hidden,false);
 rerender.cancel.events.click();assert.equal(rerender.preview.children[0].textContent,"Existing");assert.equal(f.drafts.has(id),false);
});
function store(records){
 return {captureState:async()=>null,list:async()=>records,get:async id=>records.find(m=>m.id===id),readChunk:async(id,sequence)=>({recordingId:id,sequence,frames:2,pcm:new Int16Array([123,-456]).buffer}),getCalibrationTests:async()=>({ambient:null,voice:null})};
}
test("transcription survives ZIP backup/restore and legacy backup defaults to empty",async()=>{
 for(const record of [{...original,transcription:"Hello!\nWorld."},Object.fromEntries(Object.entries(original).filter(([k])=>k!=="transcription"))]){
  const db=store([record]),zip=await buildBackupVolume(db,await planBackup(db),0),plan=await inspectBackup([zip]);
  assert.equal(plan.records[0].target.transcription,record.transcription??"");
 }
});
test("malformed transcript is rejected during restore",async()=>{
 const db=store([original]),zip=await buildBackupVolume(db,await planBackup(db),0);
 const entries=await readStudioZip(zip),meta=JSON.parse(await entries.get("manifest.json").text());
 meta.parts[0].recording.transcription={bad:true};entries.set("manifest.json",new Blob([JSON.stringify(meta)]));
 await assert.rejects(inspectBackup([await zipStore([...entries].map(([path,blob])=>({path,blob})))]),/Invalid recording transcription/);
});
test("large transcripts split backup volumes before manifest exceeds JSON limit",async()=>{
 const records=Array.from({length:50},(_,i)=>({...original,id:i.toString(16).padStart(32,"0"),transcription:"x".repeat(MAX_TRANSCRIPTION_LENGTH),frames:0,bytes:0,chunkCount:0}));
 const db=store(records),plan=await planBackup(db);assert.ok(plan.volumes.length>1);
 const zips=[];for(let i=0;i<plan.volumes.length;i++)zips.push(await buildBackupVolume(db,plan,i));
 const restored=await inspectBackup(zips);
 assert.equal(restored.records.length,50);assert.ok(restored.records.every(r=>r.target.transcription.length===MAX_TRANSCRIPTION_LENGTH));
});

test("transcribing status blinks only during inference and clears when paused or completed",()=>{
 const f=field(original);
 f.root.setProgress("Loading Whisper…","loading");
 assert.equal(f.status.textContent,"Loading Whisper…");
 assert.doesNotMatch(f.status.className,/is-transcribing/);
 f.root.setProgress("Transcribing locally with Whisper tiny…","transcribing");
 assert.equal(f.status.textContent,"Transcribing audio...");
 assert.match(f.status.className,/is-transcribing/);
 f.preview.events.click();assert.equal(f.status.textContent,"Transcribing audio...");
 f.cancel.events.click();assert.match(f.status.className,/is-transcribing/);
 f.root.setProgress("","paused");
 assert.equal(f.status.textContent,"Waiting for local transcription…");
 assert.doesNotMatch(f.status.className,/is-transcribing/);
 f.root.setProgress("Transcribing locally…","transcribing");
 f.root.updateTranscription({...original,transcription:"Recognized",transcriptionState:"complete"});
 assert.equal(f.status.textContent,"");
 assert.doesNotMatch(f.status.className,/is-transcribing/);
 assert.equal(f.preview.children[0].textContent,"Recognized");
});

test("category edits preserve transcription and survive backup/restore",async()=>{
 const tagged=editRecordingManifest({...original,transcription:"Hello",transcriptionState:"complete"},{categories:" Family, Greetings, family, , Meals "});
 assert.deepEqual(tagged.categories,["Family","Greetings","Meals"]);
 assert.equal(tagged.transcription,"Hello");assert.equal(tagged.transcriptionState,"complete");
 assert.deepEqual(editRecordingManifest(tagged,{categories:""}).categories,[]);
 assert.throws(()=>editRecordingManifest(tagged,{categories:123}));
 const db=store([tagged]),zip=await buildBackupVolume(db,await planBackup(db),0),plan=await inspectBackup([zip]);
 assert.deepEqual(plan.records[0].target.categories,tagged.categories);
 const legacy={...original};delete legacy.categories;
 const old=store([legacy]),oldZip=await buildBackupVolume(old,await planBackup(old),0);
 assert.deepEqual((await inspectBackup([oldZip])).records[0].target.categories,[]);
});
