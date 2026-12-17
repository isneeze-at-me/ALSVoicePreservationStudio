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
