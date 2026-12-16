import test from "node:test";import assert from "node:assert/strict";import {voiceResult} from "../public/src/audio-quality.js";
const frames=(peak,level=peak-10,n=100)=>Array.from({length:n},(_,i)=>({time:i/20,peak,level,clipped:false}));
test("good peak range with natural pauses",()=>{const p=frames(-15);for(let i=0;i<70;i++)Object.assign(p[i],{peak:-90,level:-90});assert.equal(voiceResult(p).verdict,"good");});
test("quiet, high and clipped signals",()=>{assert.equal(voiceResult(frames(-35)).verdict,"quiet");assert.equal(voiceResult(frames(-3)).verdict,"high");assert.equal(voiceResult(frames(-.5)).verdict,"overload");});
test("silence or sparse input is inconclusive",()=>{assert.equal(voiceResult(frames(-90)).verdict,"uncertain");assert.equal(voiceResult(frames(-15,-25,4)),null);});
test("single clipped observation is not discarded",()=>{const p=frames(-15);p[0].clipped=true;assert.equal(voiceResult(p).verdict,"overload");});
