import test from "node:test";
import assert from "node:assert/strict";
import {applyBackupProgress,describeBackupState,backupFingerprint} from "../public/src/backup-history.js";
import {createFolderSaver} from "../public/src/device-save.js";
const fingerprint="a".repeat(64),backupId="b".repeat(32),base={fingerprint,backupId,volumes:2,recordingCount:1,createdAt:"2026-12-17T00:00:00Z"};
const state={kind:"ready",hasData:true,fingerprint};
test("prepared vs partial vs requested vs completely verified",()=>{
 let h=applyBackupProgress(null,{...base,result:"prepared"},1);assert.equal(h.lastVerified,null);assert.match(describeBackupState(state,h),/needed/);
 h=applyBackupProgress(h,{...base,result:"verified",part:0},2);assert.equal(h.lastVerified,null);assert.match(describeBackupState(state,h),/incomplete/);
 h=applyBackupProgress(h,{...base,result:"requested",part:1},3);assert.equal(h.lastVerified,null);assert.match(describeBackupState(state,h),/not been fully verified/);
 h=applyBackupProgress(h,{...base,result:"verified",part:1},4);assert.equal(h.lastVerified.at,4);assert.match(describeBackupState(state,h),/saved and verified/);
 h=applyBackupProgress(h,{...base,result:"requested",part:0},5);assert.equal(h.attempts[0].parts[0],"verified");assert.equal(h.lastVerified.at,4);
 assert.match(describeBackupState({...state,fingerprint:"c".repeat(64)},h),/changed/);
});
test("incomplete newer attempts do not erase last verified backup",()=>{
 let h=applyBackupProgress(null,{...base,result:"verified",part:0},1);
 h=applyBackupProgress(h,{...base,result:"verified",part:1},2);
 for(let i=0;i<10;i++)h=applyBackupProgress(h,{...base,backupId:i.toString(16).padStart(32,"0"),result:"prepared",fingerprint:"c".repeat(64)},i+3);
 assert.equal(h.attempts.length,8);assert.equal(h.lastVerified.backupId,backupId);
});
test("fingerprint detects recording, calibration audio and appearance changes",async()=>{
 const m={id:"a",title:"One",bytes:2},tests={ambient:{audio:new Blob(["a"]),capturedAt:1},voice:null},appearance={size:"standard",contrast:"standard"};
 const a=await backupFingerprint([m],tests,appearance);
 assert.equal(a,await backupFingerprint([{bytes:2,title:"One",id:"a"}],tests,appearance));
 assert.notEqual(a,await backupFingerprint([{...m,title:"Two"}],tests,appearance));
 assert.notEqual(a,await backupFingerprint([m],{...tests,ambient:{...tests.ambient,audio:new Blob(["b"])}},appearance));
 assert.notEqual(a,await backupFingerprint([m],tests,{...appearance,size:"large"}));
});
test("folder selection, reuse and forgetting do not delete files",async()=>{
 let saved=null,choices=0;const handle={kind:"directory",name:"Voice",queryPermission:async()=>"granted"};
 const env={showDirectoryPicker:async()=>{choices++;return handle;}};
 const db={getSaveFolder:async()=>saved,setSaveFolder:async h=>{saved=h;},clearSaveFolder:async()=>{saved=null;}};
 const folder=createFolderSaver(()=>db,env);await folder.load();assert.equal(folder.info().name,null);
 assert.equal(await folder.ensureFolder(),handle);assert.equal(await folder.ensureFolder(),handle);assert.equal(choices,1);assert.equal(saved,handle);await folder.forget();assert.equal(folder.info().name,null);assert.equal(saved,null);
});
