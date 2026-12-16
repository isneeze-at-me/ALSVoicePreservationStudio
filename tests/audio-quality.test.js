import test from "node:test";
import assert from "node:assert/strict";
import {dbfs,frameStats,summarize,advice} from "../public/src/audio-quality.js";
test("known amplitude and clipping",()=>{assert.ok(Math.abs(dbfs(.1)+20)<1e-9);const f=frameStats([.5,-.5]);assert.equal(f.rms,.5);assert.equal(f.peak,.5);assert.equal(f.clipped,0);assert.equal(frameStats([1,-1,0]).clipped,2);});
test("silence is finite and empty check has no result",()=>{assert.ok(Number.isFinite(dbfs(0)));assert.equal(summarize([]),null);assert.ok(summarize([frameStats([0])]).median<=-85);});
test("advice distinguishes quiet voice and clipping",()=>{const quiet=summarize([frameStats([.001])]);const loud=summarize([frameStats([1])]);assert.ok(advice(null,quiet).some(t=>t.includes("quiet")));assert.ok(advice(null,loud).some(t=>t.includes("digital limit")));});
test("relative background separation is advisory",()=>{const n=summarize([frameStats([.01])]);const v=summarize([frameStats([.1])]);assert.ok(advice(n,v).some(t=>t.includes("useful level difference")));});
