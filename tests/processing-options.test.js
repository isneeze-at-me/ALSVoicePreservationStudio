import test from "node:test";import assert from "node:assert/strict";import {recommendProcessing} from "../public/src/processing-options.js";
const clean={zeroPercent:0,activeSeconds:4,activeRmsDb:-20,peakDb:-6,clippedSamples:0,longestDigitalSilence:0,activePeakSpread:10};
test("clean source defaults to no processing",()=>{assert.ok(Object.values(recommendProcessing(clean)).every(x=>!x.on));});
test("quiet source with headroom recommends volume, not noise removal",()=>{const r=recommendProcessing({...clean,activeRmsDb:-32,peakDb:-18});assert.equal(r.normalize.on,true);assert.equal(r.noise.on,false);assert.equal(r.compression.on,false);});
test("internal pauses are never an effect; clipped source avoids gain",()=>{assert.equal(Object.hasOwn(recommendProcessing({...clean,longestDigitalSilence:6}),"silence"),false);assert.equal(Object.hasOwn(recommendProcessing({...clean,longestQuietSeconds:10}),"silence"),false);assert.equal(recommendProcessing({...clean,clippedSamples:2,peakDb:0}).normalize.on,false);assert.ok(Object.values(recommendProcessing({...clean,zeroPercent:100})).every(x=>!x.on));});

test("edge trim recommends On only when either detected edge exceeds one second",()=>{
 const crop={sampleRate:8000,leadingSilenceFrames:8000,trailingSilenceFrames:8000};
 assert.equal(recommendProcessing({...clean,edgeTrim:crop}).edgeTrim.on,false);
 assert.equal(recommendProcessing({...clean,edgeTrim:{...crop,leadingSilenceFrames:8001}}).edgeTrim.on,true);
 assert.equal(recommendProcessing({...clean,edgeTrim:{...crop,trailingSilenceFrames:16000}}).edgeTrim.on,true);
 assert.equal(Object.hasOwn(recommendProcessing({...clean,longestDigitalSilence:8}),"silence"),false);
});

import {explainFilterSelection} from "../public/src/processing-options.js";
const summarize=(a,choices)=>{const recommendations=recommendProcessing(a);return explainFilterSelection(a,recommendations,choices||Object.fromEntries(Object.entries(recommendations).map(([k,v])=>[k,v.on])));};
test("inspection summary explains active automatic filters in plain English",()=>{
 const a={...clean,activeRmsDb:-32,peakDb:-18,edgeTrim:{sampleRate:8000,leadingSilenceFrames:54400,trailingSilenceFrames:82400}};
 const s=summarize(a);
 assert.match(s.text,/extra quiet time before and after you speak, so Trim Beginning and Ending Silence is turned on/);
 assert.match(s.text,/a little quiet, so Adjust Volume is turned on/);
 assert.doesNotMatch(s.text,/headroom|samples|dB|approving|crop removes/i);
});
test("summary handles loud, unchanged, silent and manually overridden selections",()=>{
 assert.match(summarize({...clean,activeRmsDb:-15,peakDb:-2}).text,/a little too loud, so Adjust Volume is turned on/);
 assert.match(summarize(clean).text,/no filters were chosen/);
 assert.match(summarize({...clean,zeroPercent:100}).text,/couldn’t hear any sound/);
 const quiet={...clean,activeRmsDb:-32,peakDb:-18};const overridden=summarize(quiet,{edgeTrim:false,normalize:false,noise:true,compression:false});
 assert.match(overridden.text,/I recommend Adjust Volume/);assert.doesNotMatch(overridden.text,/Adjust Volume is turned on/);assert.match(overridden.text,/your own changes/);
 assert.match(explainFilterSelection(null,{},{}).heading,/saved filters/);
});
