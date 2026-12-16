import test from "node:test";
import assert from "node:assert/strict";
import {audioInputs,activeInput,stopStream,permissionMessage} from "../public/src/microphone-selection.js";
const inputs=[{kind:"audioinput",deviceId:"a",label:"Built-in"},{kind:"audioinput",deviceId:"b",label:"USB"},{kind:"audiooutput",deviceId:"c",label:"Speaker"},{kind:"audioinput",deviceId:"",label:""}];
test("only selectable audio inputs",()=>assert.deepEqual(audioInputs(inputs).map(d=>d.deviceId),["a","b"]));
test("prefer actual track ID",()=>assert.equal(activeInput(inputs,{deviceId:"b"},"Built-in").deviceId,"b"));
test("unknown track ID is not guessed",()=>assert.equal(activeInput(inputs,{deviceId:"missing"},"USB"),null));
test("unique label fallback",()=>assert.equal(activeInput(inputs,{},"USB").deviceId,"b"));
test("ambiguous labels not guessed",()=>assert.equal(activeInput([...inputs,{kind:"audioinput",deviceId:"d",label:"USB"}],{},"USB"),null));
test("stop all tracks",()=>{let n=0;stopStream({getTracks:()=>[{stop:()=>n++},{stop:()=>n++}]});assert.equal(n,2);});
test("permission denial clear",()=>assert.match(permissionMessage({name:"NotAllowedError"}),/not granted/));

import {visibleInputs,SYSTEM_MIC} from "../public/src/microphone-selection.js";
test("mobile input with hidden IDs remains selectable",()=>assert.equal(visibleInputs([],{label:"",getSettings:()=>({})})[0].deviceId,SYSTEM_MIC));
test("identified input is not duplicated",()=>assert.deepEqual(visibleInputs(inputs,{label:"USB",getSettings:()=>({deviceId:"b"})}),audioInputs(inputs)));
test("missing getSettings tolerated",()=>assert.equal(visibleInputs([],{label:"Built-in"})[0].label,"Built-in"));
