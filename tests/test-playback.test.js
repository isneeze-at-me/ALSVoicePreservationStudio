import test from "node:test";import assert from "node:assert/strict";import {capturePreview} from "../public/src/test-playback.js";
class FakeRecorder extends EventTarget{state="inactive";mimeType="audio/webm";start(){this.state="recording";}stop(){this.state="inactive";this.dispatchEvent(Object.assign(new Event("dataavailable"),{data:new Blob(["test"])}));this.dispatchEvent(new Event("stop"));}}
test("preview resolves temporary audio on finish",async()=>{const c=capturePreview({},FakeRecorder);assert.equal(await (await c.finish()).text(),"test");});
test("discard drops recording",async()=>{const c=capturePreview({},FakeRecorder);c.discard();assert.equal(await c.finish(),null);});
test("unsupported recorder does not block check",()=>{assert.equal(capturePreview({},null),null);});

test("discard invalidates pending asynchronous recorder completion",async()=>{
 class DelayedRecorder extends EventTarget{static instance;state="inactive";mimeType="audio/webm";constructor(){super();DelayedRecorder.instance=this;}start(){this.state="recording";}stop(){this.state="inactive";}}
 const c=capturePreview({},DelayedRecorder);const pending=c.finish();c.discard();
 DelayedRecorder.instance.dispatchEvent(Object.assign(new Event("dataavailable"),{data:new Blob(["late audio"])}));DelayedRecorder.instance.dispatchEvent(new Event("stop"));
 assert.equal(await pending,null);assert.equal(await c.finish(),null);
});
test("completed preview cannot return a retained Blob",async()=>{const c=capturePreview({},FakeRecorder);assert.ok(await c.finish());assert.equal(await c.finish(),null);c.discard();});
