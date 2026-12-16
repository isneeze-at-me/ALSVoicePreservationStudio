import test from "node:test";
import assert from "node:assert/strict";
import { inspectCapabilities } from "../public/src/capabilities.js";

test("absent browser APIs are reported without throwing", () => {
  const rows = inspectCapabilities({});
  assert.equal(rows.length, 10);
  assert.ok(rows.every(row => !row.available));
});
test("feature detection does not invoke microphone or storage APIs", () => {
  const neverCall = () => { throw new Error("API must not be invoked"); };
  const rows = inspectCapabilities({
    isSecureContext: true,
    navigator: {
      mediaDevices: {getUserMedia: neverCall},
      storage: {getDirectory: neverCall, persist: neverCall},
      wakeLock: {request: neverCall}
    },
    AudioContext: neverCall, AudioWorkletNode: neverCall,
    indexedDB: {}, Blob: neverCall, URL: {createObjectURL: neverCall},
    crypto: {subtle: {}}
  });
  assert.ok(rows.every(row => row.available));
});
test("optional features do not count as required", () => {
  const rows = inspectCapabilities({});
  assert.equal(rows.filter(row => row.required).length, 6);
});
