import test from "node:test";
import assert from "node:assert/strict";
import {ambientResult,AMBIENT_LIMIT} from "../public/src/audio-quality.js";
const points=level=>Array.from({length:200},(_,i)=>({time:i/20,level}));
test("all measured seconds meet maximum",()=>{const r=ambientResult(points(AMBIENT_LIMIT));assert.equal(r.pass,true);assert.equal(r.levels.length,10);});
test("single loud observation fails",()=>{const p=points(-55);p[91].level=-30;const r=ambientResult(p);assert.equal(r.pass,false);assert.equal(r.max,-30);});
test("silence inconclusive and partial test invalid",()=>{assert.equal(ambientResult(points(-90)).uncertain,true);assert.equal(ambientResult(points(-50).slice(0,100)),null);});
