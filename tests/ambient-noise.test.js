import test from "node:test";
import assert from "node:assert/strict";
import {ambientResult,AMBIENT_LIMIT,AMBIENT_SECONDS} from "../public/src/audio-quality.js";
const points=level=>Array.from({length:AMBIENT_SECONDS*20},(_,i)=>({time:i/20,level}));
test("complete 15 second capture evaluates ten consecutive seconds",()=>{const r=ambientResult(points(AMBIENT_LIMIT));assert.equal(r.pass,true);assert.equal(r.levels.length,10);assert.equal(r.end-r.start,10);});
test("startup noise excluded when a quiet contiguous interval exists",()=>{const p=points(-55);for(const q of p)if(q.time<2)q.level=-25;const r=ambientResult(p);assert.equal(r.pass,true);assert.ok(r.start>=1.95);assert.equal(r.max,-55);});
test("noise in every possible window fails; quiet seconds cannot be spliced",()=>{const p=points(-55);p[150].level=-30;const r=ambientResult(p);assert.equal(r.pass,false);assert.equal(r.max,-30);});
test("late disturbance can be excluded",()=>{const p=points(-55);for(const q of p)if(q.time>=13)q.level=-20;assert.equal(ambientResult(p).pass,true);});
test("silence inconclusive and incomplete capture invalid",()=>{assert.equal(ambientResult(points(-90)).uncertain,true);assert.equal(ambientResult(points(-50).slice(0,200)),null);});
test("fractional start can avoid noises near both edges",()=>{const p=points(-55);for(const q of p)if(q.time<2.35||q.time>=12.45)q.level=-20;const r=ambientResult(p);assert.equal(r.pass,true);assert.ok(r.start>=2.30&&r.end<=12.46);});

test("revised -35 dBFS boundary passes inclusive, above fails",()=>{assert.equal(AMBIENT_LIMIT,-35);assert.equal(ambientResult(points(-37)).pass,true);assert.equal(ambientResult(points(-35)).pass,true);assert.equal(ambientResult(points(-34.9)).pass,false);});
