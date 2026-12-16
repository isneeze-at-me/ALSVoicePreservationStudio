import test from "node:test";import assert from "node:assert/strict";import {capturePreview} from "../public/src/test-playback.js";
class FakeRecorder extends EventTarget{state="inactive";mimeType="audio/webm";start(){this.state="recording";}stop(){this.state="inactive";this.dispatchEvent(Object.assign(new Event("dataavailable"),{data:new Blob(["test"])}));this.dispatchEvent(new Event("stop"));}}
test("preview resolves temporary audio on finish",async()=>{const c=capturePreview({},FakeRecorder);assert.equal(await (await c.finish()).text(),"test");});
test("discard drops recording",async()=>{const c=capturePreview({},FakeRecorder);c.discard();assert.equal(await c.finish(),null);});
test("unsupported recorder does not block check",()=>{assert.equal(capturePreview({},null),null);});
