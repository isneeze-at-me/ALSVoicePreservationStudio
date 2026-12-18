import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {createPCMRecorder} from "../public/src/pcm-recorder.js";
import {writeNewVerifiedFile,savePreparedWav} from "../public/src/device-save.js";
import {planBackup,buildBackupVolume} from "../public/src/backup.js";
import {inspectBackup} from "../public/src/restore.js";
import {zipStore,sha256,safePath} from "../public/src/zip-store.js";
import {readStudioZip} from "../public/src/zip-read.js";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
test("recording edit navigation does not send local recording ID in a query",()=>{
 assert.match(read("src/library-page.js"),/post-processing\.html#id=/);
 assert.doesNotMatch(read("src/library-page.js"),/post-processing\.html\?id=/);
 assert.match(read("src/post-processing-page.js"),/location\.hash\.slice\(1\)/);
});
test("pending microphone permission is fenced when page hidden",async()=>{
 const doc=new EventTarget();doc.visibilityState="visible";let resolve,stops=0;
 class Audio{state="running";resume(){return Promise.resolve();}close(){this.state="closed";return Promise.resolve();}}
 const recorder=createPCMRecorder({environment:{document:doc,isSecureContext:true,AudioContext:Audio,AudioWorkletNode:class{},navigator:{mediaDevices:{getUserMedia:()=>new Promise(r=>{resolve=r;})}}}});
 const pending=recorder.start();doc.visibilityState="hidden";doc.dispatchEvent(new Event("visibilitychange"));
 resolve({getTracks:()=>[{stop:()=>stops++}]});
 await assert.rejects(pending,/cancelled/i);assert.equal(stops,1);
});
test("existing device file is not overwritten by a verified picker",async()=>{
 let writes=0;const target={getFile:async()=>new Blob(["precious"]),createWritable:async()=>{writes++;throw Error("must not write");}};
 await assert.rejects(writeNewVerifiedFile(target,new Blob(["new"])),/already exists/);
 await assert.rejects(savePreparedWav(new Blob(["new"]),"voice.wav",{showSaveFilePicker:async()=>target}),/already exists/);
 assert.equal(writes,0);
});
test("ZIP reserved names and marked special files rejected",async()=>{
 for(const path of ["CON.wav","foo/AUX","C:/x","a/../b","a/COM1.txt"])assert.equal(safePath(path),false,path);
 const zip=await zipStore([{path:"okay.txt",blob:new Blob(["x"])}]),bytes=new Uint8Array(await zip.arrayBuffer());
 const view=new DataView(bytes.buffer),offset=view.getUint32(bytes.length-22+16,true);
 view.setUint32(offset+38,0xa1ff0000,true);
 await assert.rejects(readStudioZip(new Blob([bytes])));
});
const profile={version:1,sampleRate:48000,deviceId:"microphone",power:Array(1025).fill(1)};
const ambient={profile,audio:new Blob(["ambient"],{type:"audio/webm;codecs=opus"}),capturedAt:1,result:{start:0,end:10,max:-50,energy:0.001,levels:Array(10).fill(-50),pass:true,uncertain:false}};
const voice={capturedAt:2,ambientCapturedAt:1,deviceId:"microphone",sampleRate:48000,calibration:{status:"good",gainDb:2,peak:-12,typical:-18,adjusted:-16,requiredActivePeak:-24},result:{levels:[-12],peak:-12,typical:-18,clipped:false,verdict:"good"}};
const db={captureState:async()=>null,list:async()=>[],getCalibrationTests:async()=>({ambient,voice})};
test("legitimate calibration data round trips as historical, unknown fields stripped",async()=>{
 const withExtra={...db,getCalibrationTests:async()=>({ambient:{...ambient,untrusted:{nested:"not stored"}},voice:{...voice,extra:"not stored"}})};
 const zip=await buildBackupVolume(withExtra,await planBackup(withExtra),0);const plan=await inspectBackup([zip]);
 assert.deepEqual(plan.calibration.ambient.profile,profile);assert.equal(await plan.calibration.ambient.audio.text(),"ambient");
 assert.equal(plan.calibration.ambient.untrusted,undefined);assert.equal(plan.calibration.voice.extra,undefined);
 assert.equal(plan.calibration.voice.calibration.gainDb,2);
});
test("tampered calibration with valid checksums still fails schema checks",async()=>{
 const zip=await buildBackupVolume(db,await planBackup(db),0),entries=await readStudioZip(zip),manifest=JSON.parse(await entries.get("manifest.json").text());
 const altered=JSON.parse(await entries.get("calibration/ambient.json").text());altered.profile.power=[1];
 const blob=new Blob([JSON.stringify(altered)]);entries.set("calibration/ambient.json",blob);
 const file=manifest.files.find(f=>f.path==="calibration/ambient.json");file.bytes=blob.size;file.sha256=await sha256(blob);
 entries.set("manifest.json",new Blob([JSON.stringify(manifest)]));
 await assert.rejects(inspectBackup([await zipStore([...entries].map(([path,blob])=>({path,blob})))]),/Invalid ambient calibration/);
});
test("many zero-length recording manifests produce bounded archive volumes",async()=>{
 const records=Array.from({length:1001},(_,i)=>({id:i.toString(16).padStart(32,"0"),status:"interrupted",bytes:0,frames:0,chunkCount:0}));
 const store={captureState:async()=>null,list:async()=>records,getCalibrationTests:async()=>({ambient:null,voice:null})};
 const p=await planBackup(store);assert.equal(p.volumes.length,2);assert.equal(p.volumes[0].length,1000);assert.equal(p.volumes[1].length,1);
});
test("no remote runtime assets, risky HTML injection, or upload APIs in reviewed source",()=>{
 const root=new URL("../public/",import.meta.url);
 for(const file of readdirSync(root).filter(x=>x.endsWith(".html"))){
  const html=read(file);assert.match(html,/script-src 'self'/);assert.match(html,/connect-src 'none'/);assert.doesNotMatch(html,/unsafe-inline|unsafe-eval|\bping\s*=|<meta[^>]+http-equiv=["']refresh/i);
 }
 for(const file of readdirSync(new URL("assets/",root)).filter(x=>x.endsWith(".css")))assert.doesNotMatch(read("assets/"+file),/@import|url\(\s*["']?(?:https?:|\/\/)/i);
 for(const file of readdirSync(new URL("src/",root)).filter(x=>x.endsWith(".js")))assert.doesNotMatch(read("src/"+file),/\b(?:fetchLater|WebTransport|XMLHttpRequest|WebSocket|sendBeacon|RTCPeerConnection|EventSource|Function)\s*\(|\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/);
});
