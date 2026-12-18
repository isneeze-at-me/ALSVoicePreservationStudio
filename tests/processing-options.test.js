import test from "node:test";import assert from "node:assert/strict";import {recommendProcessing} from "../public/src/processing-options.js";
const clean={zeroPercent:0,activeSeconds:4,activeRmsDb:-20,peakDb:-6,clippedSamples:0,longestDigitalSilence:0,activePeakSpread:10};
test("clean source defaults to no processing",()=>{assert.ok(Object.values(recommendProcessing(clean)).every(x=>!x.on));});
test("quiet source with headroom recommends volume, not noise removal",()=>{const r=recommendProcessing({...clean,activeRmsDb:-32,peakDb:-18});assert.equal(r.normalize.on,true);assert.equal(r.noise.on,false);assert.equal(r.compression.on,false);});
test("only long exact silence triggers silence recommendation; clipped source avoids gain",()=>{assert.equal(recommendProcessing({...clean,longestDigitalSilence:6}).silence.on,true);assert.equal(recommendProcessing({...clean,longestQuietSeconds:10}).silence.on,false);assert.equal(recommendProcessing({...clean,clippedSamples:2,peakDb:0}).normalize.on,false);assert.ok(Object.values(recommendProcessing({...clean,zeroPercent:100})).every(x=>!x.on));});

test("edge trim recommends On only when either detected edge exceeds one second",()=>{
 const crop={sampleRate:8000,leadingSilenceFrames:8000,trailingSilenceFrames:8000};
 assert.equal(recommendProcessing({...clean,edgeTrim:crop}).edgeTrim.on,false);
 assert.equal(recommendProcessing({...clean,edgeTrim:{...crop,leadingSilenceFrames:8001}}).edgeTrim.on,true);
 assert.equal(recommendProcessing({...clean,edgeTrim:{...crop,trailingSilenceFrames:16000}}).edgeTrim.on,true);
 assert.equal(recommendProcessing({...clean,longestDigitalSilence:8,longestInternalDigitalSilence:0}).silence.on,false);
});
