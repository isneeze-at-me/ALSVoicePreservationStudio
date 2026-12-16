import test from "node:test";
import assert from "node:assert/strict";
import {detectDevice,microphoneInstructions} from "../src/device-guide.js";
test("Windows NT 10 does not establish Windows 10",async()=>assert.equal((await detectDevice({userAgent:"Windows NT 10.0"})).platform,"windows"));
test("Windows 11 client hint",async()=>assert.equal((await detectDevice({userAgentData:{platform:"Windows",getHighEntropyValues:async keys=>{assert.deepEqual(keys,["platformVersion"]);return {platformVersion:"13.0.0"};}}})).platform,"win11"));
test("iPad desktop mode",async()=>assert.equal((await detectDevice({platform:"MacIntel",maxTouchPoints:5})).platform,"ipad"));
test("Android precedes Linux",async()=>assert.equal((await detectDevice({userAgent:"Linux; Android 10"})).platform,"android"));
test("external instructions change",()=>{assert.match(microphoneInstructions("iphone",true)[0],/Connect/);assert.doesNotMatch(microphoneInstructions("iphone",false)[0],/Connect/);});
test("unknown device fallback",async()=>assert.equal((await detectDevice({})).platform,"other"));

test("frozen Mac UA is not treated as Catalina",async()=>assert.equal((await detectDevice({platform:"MacIntel",userAgent:"Mac OS X 10_15_7"})).platform,"mac"));
test("Mac client hint selects newer settings",async()=>assert.deepEqual(await detectDevice({userAgentData:{platform:"macOS",getHighEntropyValues:async()=>({platformVersion:"14.2.0"})}}),{platform:"mac-new",version:"macOS 14.2.0"}));
test("iPhone UA version when exposed",async()=>assert.deepEqual(await detectDevice({userAgent:"iPhone; CPU iPhone OS 18_2 like Mac OS X"}),{platform:"iphone",version:"iOS 18.2"}));
test("reduced Android UA does not assert version 10",async()=>assert.equal((await detectDevice({userAgent:"Linux; Android 10; Chrome/140.0.0.0"})).version,""));
test("blocked hints leave Windows version unknown",async()=>assert.equal((await detectDevice({userAgent:"Windows NT 10.0",userAgentData:{platform:"Windows",getHighEntropyValues:async()=>{throw Error("blocked")}}})).platform,"windows"));
