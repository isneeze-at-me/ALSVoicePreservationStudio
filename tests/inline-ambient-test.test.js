import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInlineAmbientTest} from "../public/src/inline-ambient-test.js";
function fixture({amplitude=.005,deviceId="mic",muted=false}={}){
 let clock=0,stopped=0,closed=0,discarded=0,finished=0,tickId=0;
 const intervals=new Set(),track=new EventTarget();
 Object.assign(track,{muted,readyState:"live",getSettings:()=>({deviceId,echoCancellation:false,noiseSuppression:false,autoGainControl:false}),stop(){stopped++;track.readyState="ended";}});
 const stream={getAudioTracks:()=>[track],getTracks:()=>[track]};
 const env={isSecureContext:true,navigator:{mediaDevices:{getUserMedia:async()=>stream}},performance:{now:()=>clock},
  setTimeout:()=>++tickId,clearTimeout(){},setInterval(callback,ms){const id=++tickId;intervals.add(id);function next(){if(!intervals.has(id))return;clock+=ms;callback();if(intervals.has(id))queueMicrotask(next);}queueMicrotask(next);return id;},clearInterval:id=>intervals.delete(id),
  AudioContext:class{
   constructor({sampleRate}){this.sampleRate=sampleRate;this.state="suspended";}
   async resume(){this.state="running";}
   async close(){this.state="closed";closed++;}
   createMediaStreamSource(){return {connect(){},disconnect(){}};}
   createAnalyser(){return {disconnect(){},getFloatTimeDomainData(a){for(let i=0;i<a.length;i++)a[i]=amplitude*Math.sin(i*.2);}};}
  }};
 const capture=()=>({async finish(){finished++;return new Blob(["sound"],{type:"audio/webm"});},discard(){discarded++;}});
 return {env,capture,counts:()=>({stopped,closed,discarded,finished,intervals:intervals.size})};
}
const record={id:"a".repeat(32),microphoneId:"mic",sampleRate:48000};
test("15 second inline capture measures live levels, builds and returns accepted ambient spectrum",async()=>{
 const f=fixture(),ticks=[];let ended=0;
 const result=await runInlineAmbientTest(record,{...f,onTick:t=>ticks.push(t),onCaptureEnd:()=>ended++});
 assert.equal(ticks[0].seconds,15);assert.equal(ticks.at(-1).seconds,1);
 assert.ok(ticks.every(t=>t.level<-38));assert.equal(ended,1);
 assert.ok(result.audio.size);assert.equal(result.profile.deviceId,"mic");assert.equal(result.profile.power.length,1025);assert.equal(result.result.pass,true);
 assert.deepEqual(f.counts(),{stopped:1,closed:1,discarded:1,finished:1,intervals:0});
});
test("noisy or muted retest refuses a candidate and releases microphone",async()=>{
 for(const [opts,message] of [[{amplitude:.1},/Too noisy/],[{amplitude:0},/Not enough sound/],[{muted:true},/No live microphone/]]){
  const f=fixture(opts);
  await assert.rejects(runInlineAmbientTest(record,f),message);
  assert.equal(f.counts().stopped,1);assert.equal(f.counts().closed,1);assert.equal(f.counts().finished,0);assert.equal(f.counts().intervals,0);
 }
});
test("different microphone is rejected; legacy confirmation binds to original recording",async()=>{
 const f=fixture({deviceId:"other"});
 await assert.rejects(runInlineAmbientTest(record,f),/does not match/);
 const legacy=await runInlineAmbientTest({...record,microphoneId:null},fixture({deviceId:"other"}));
 assert.equal(legacy.confirmedRecordingId,record.id);assert.equal(legacy.profile.deviceId,"other");
});
test("interruption cancels live capture and releases resources",async()=>{
 const f=fixture(),controller=new AbortController();
 await assert.rejects(runInlineAmbientTest(record,{...f,signal:controller.signal,onTick:()=>controller.abort()}),/interrupted/);
 assert.equal(f.counts().stopped,1);assert.equal(f.counts().closed,1);assert.equal(f.counts().intervals,0);
});
test("processing page uses one temporary row under clicked button; errors clear on retry",()=>{
 const html=readFileSync(new URL("../public/post-processing.html",import.meta.url),"utf8"),js=readFileSync(new URL("../public/src/post-processing-page.js",import.meta.url),"utf8");
 assert.match(html,/id="processing-ambient-live" class="library-playback-row" hidden><span id="processing-ambient-time"/);
 assert.match(html,/id="processing-ambient-error"[^>]*role="alert" hidden/);
 assert.match(js,/clicked.after\(ambientPanel\);ambientPanel.hidden=false;ambientError.hidden=true;ambientError.textContent=""/);
 assert.match(js,/onCaptureEnd:\(\)=>\{if\(current\(\)\)ambientLive.hidden=true/);
 assert.match(js,/ambientJob=null;ambientLive.hidden=true;lockAmbientControls\(false\)/);
 assert.match(js,/await saveLatestAmbient\(candidate.audio,candidate.profile/);
 assert.doesNotMatch(js,/import ".\/comfort-loader/);
});
