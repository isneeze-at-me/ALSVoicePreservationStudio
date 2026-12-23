import test from "node:test";import assert from "node:assert/strict";import {inspectionAmbientProfile,matchingAmbientProfile,saveLatestAmbient,hasUsableAmbientSample,ambientSilenceReference} from "../public/src/ambient-sample.js";import {noisePower,FFT_SIZE} from "../public/src/noise-reduction.js";import {renderEnhanced} from "../public/src/processing-engine.js";
const profile={version:1,sampleRate:8000,deviceId:"mic",power:Array(1025).fill(1)},audio=new Blob(["audio"]),sample={profile,audio,capturedAt:1};
test("latest sample requires exact known microphone and native sample rate",()=>{assert.equal(matchingAmbientProfile(sample,{microphoneId:"mic",sampleRate:8000}),profile);for(const r of [{sampleRate:8000},{microphoneId:"other",sampleRate:8000},{microphoneId:"mic",sampleRate:48000}])assert.equal(matchingAmbientProfile(sample,r),null);});
test("ambient save passes one sample and closes local store",async()=>{let saved,closed=false;assert.equal(await saveLatestAmbient(audio,profile,1,{open:async()=>({saveAmbientSample:async x=>{saved=x;return true;},close:()=>{closed=true;}})}),true);assert.deepEqual(saved,sample);assert.equal(closed,true);});
test("noise engine uses supplied ambient profile without selecting speech interval",async()=>{const s=Float32Array.from({length:8000},(_,i)=>.02*Math.sin(i*.1));const w=await renderEnhanced(s,8000,{noise:true},{ambientProfile:profile});assert.equal(w.frames,s.length);await assert.rejects(renderEnhanced(s,8000,{noise:true},{ambientProfile:{...profile,sampleRate:48000}}),/incompatible/);});

test("record prerequisite rejects missing or unusable ambient samples",()=>{assert.equal(hasUsableAmbientSample(sample),true);for(const x of [null,{}, {...sample,audio:new Blob()}, {...sample,profile:{...profile,deviceId:null}}, {...sample,capturedAt:NaN}])assert.equal(hasUsableAmbientSample(x),false);});

test("inspection requires matching ambient or explicit recording-specific legacy confirmation",()=>{const id="a".repeat(32),legacy={id,sampleRate:8000},confirmed={...sample,confirmedRecordingId:id};assert.equal(inspectionAmbientProfile(sample,legacy),null);assert.equal(inspectionAmbientProfile(confirmed,legacy),profile);assert.equal(inspectionAmbientProfile(confirmed,{...legacy,id:"b".repeat(32)}),null);assert.equal(inspectionAmbientProfile(confirmed,{...legacy,microphoneId:"other"}),null);assert.equal(inspectionAmbientProfile(confirmed,{...legacy,sampleRate:48000}),null);assert.equal(inspectionAmbientProfile(sample,{...legacy,microphoneId:"mic"}),profile);});

test("silence reference uses matching ambient spectrum and robust measured levels rather than one maximum",()=>{
 const noise=Float32Array.from({length:FFT_SIZE},(_,i)=>.0045*Math.sin(i*.9));
 const measured={...sample,profile:{...profile,power:Array.from(noisePower(noise))},result:{energy:.0045**2/2,max:-20,levels:[-50,-49,-49,-49,-49,-49,-49,-49,-49,-20]}};
 const reference=ambientSilenceReference(measured,{microphoneId:"mic",sampleRate:8000});
 assert.ok(reference.floorDb<-49&&reference.floorDb>-51);assert.equal(reference.upperDb,-49);
 assert.equal(reference.bands.length,10);assert.ok(reference.bands.every(Number.isFinite));
 assert.ok(reference.bands[4]>reference.bands[1]+20);
 assert.equal(ambientSilenceReference(measured,{microphoneId:"other",sampleRate:8000}),null);
});
