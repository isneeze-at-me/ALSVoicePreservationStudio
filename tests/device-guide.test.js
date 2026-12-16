import test from "node:test";
import assert from "node:assert/strict";
import {detectDevice,microphoneInstructions} from "../src/device-guide.js";
test("Windows NT 10 does not establish Windows 10",async()=>assert.equal((await detectDevice({userAgent:"Windows NT 10.0"})).platform,"windows"));
test("Windows 11 client hint",async()=>assert.equal((await detectDevice({userAgentData:{platform:"Windows",getHighEntropyValues:async keys=>{assert.deepEqual(keys,["platformVersion"]);return {platformVersion:"13.0.0"};}}})).platform,"win11"));
test("iPad desktop mode",async()=>assert.equal((await detectDevice({platform:"MacIntel",maxTouchPoints:5})).platform,"ipad"));
test("Android precedes Linux",async()=>assert.equal((await detectDevice({userAgent:"Linux; Android 10"})).platform,"android"));
test("external instructions change",()=>{assert.match(microphoneInstructions("iphone",true)[0],/Connect/);assert.doesNotMatch(microphoneInstructions("iphone",false)[0],/Connect/);});
test("unknown device fallback",async()=>assert.equal((await detectDevice({})).platform,"other"));
