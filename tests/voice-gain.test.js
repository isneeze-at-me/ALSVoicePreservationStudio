import test from "node:test";import assert from "node:assert/strict";import {calibrateGain,applyGain,saveGain,loadGain,clearGain} from "../public/src/voice-gain.js";
const points=(peak,n=100)=>Array.from({length:n},(_,i)=>({time:i/20,peak,level:peak-10}));
test("quiet input gets fixed boost; loud unclipped input gets cut",()=>{const q=calibrateGain(points(-30));assert.equal(q.status,"good");assert.equal(q.gainDb,18);assert.equal(calibrateGain(points(-3)).gainDb,-9);});
test("raw near clipping never concealed",()=>{assert.equal(calibrateGain(points(-.5)).status,"overload");});
test("insufficient and very quiet signals",()=>{assert.equal(calibrateGain(points(-30,5)).status,"uncertain");assert.equal(calibrateGain(points(-50)).status,"quiet");});
test("preserve headroom across peak outliers",()=>{const p=points(-35);p[0].peak=-5;assert.equal(calibrateGain(p).status,"quiet");assert.ok(calibrateGain(p).gainDb<=-1);});
test("apply fixed gain without mutating or clipping original",()=>{const a=Float32Array.of(.1,.2);const b=applyGain(a,6);assert.ok(b[0]>.19);assert.equal(a[0],Math.fround(.1));assert.deepEqual(applyGain(a,18),a);});
test("session gain scoped to mic and rate",()=>{const m=new Map(),s={setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),removeItem:k=>m.delete(k)};assert.ok(saveGain(s,"mic",48000,calibrateGain(points(-30))));assert.equal(loadGain(s,"mic",48000),18);assert.equal(loadGain(s,"other",48000),0);clearGain(s);assert.equal(loadGain(s,"mic",48000),0);});
