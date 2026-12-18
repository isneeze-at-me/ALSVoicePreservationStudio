import test from "node:test";import assert from "node:assert/strict";import {calibrateGain,applyGain,saveGain,loadGain,clearGain,ambientGainLimit,saveAmbientGain,loadAmbientGain,clearAmbientGain,adjustedVoiceLevels,boostPercent,voiceRangeStatus,voiceFailureAdvice} from "../public/src/voice-gain.js";
const points=(peak,n=100)=>Array.from({length:n},(_,i)=>({time:i/20,peak,level:peak-10}));
test("quiet input gets fixed boost; loud unclipped input gets cut",()=>{const q=calibrateGain(points(-30),18);assert.equal(q.status,"good");assert.equal(q.gainDb,18);assert.equal(calibrateGain(points(-3)).gainDb,-9);});
test("raw near clipping never concealed",()=>{assert.equal(calibrateGain(points(-.5)).status,"overload");});
test("insufficient and very quiet signals",()=>{assert.equal(calibrateGain(points(-30,5)).status,"uncertain");assert.equal(calibrateGain(points(-50)).status,"quiet");});
test("preserve headroom across peak outliers",()=>{const p=points(-35);p[0].peak=-5;assert.equal(calibrateGain(p).status,"quiet");assert.ok(calibrateGain(p).gainDb<=-1);});
test("apply fixed gain without mutating or clipping original",()=>{const a=Float32Array.of(.1,.2);const b=applyGain(a,6);assert.ok(b[0]>.19);assert.equal(a[0],Math.fround(.1));assert.deepEqual(applyGain(a,18),a);});
test("session gain scoped to mic and rate",()=>{const m=new Map(),s={setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),removeItem:k=>m.delete(k)};assert.ok(saveAmbientGain(s,"mic",48000,{max:-56,pass:true,uncertain:false}));assert.ok(saveGain(s,"mic",48000,calibrateGain(points(-30),18)));assert.equal(loadGain(s,"mic",48000),18);assert.equal(loadGain(s,"other",48000),0);clearGain(s);assert.equal(loadGain(s,"mic",48000),0);});

test("ambient cap protects measured maximum noise",()=>{for(const [max,expected] of [[-50,12],[-42,4],[-38,0],[-35,0],[-60,18]])assert.equal(ambientGainLimit({max,pass:true,uncertain:false}),expected);assert.equal(ambientGainLimit({max:-90,pass:true,uncertain:true}),0);assert.equal(ambientGainLimit({max:-30,pass:false}),0);});
test("voice calibration honors ambient cap and refuses unmeasured boost",()=>{assert.equal(calibrateGain(points(-30)).gainDb,0);assert.equal(calibrateGain(points(-30),5).status,"quiet");assert.equal(calibrateGain(points(-30),7).gainDb,7);assert.equal(calibrateGain(points(-30),7).status,"good");assert.equal(calibrateGain(points(-3),0).gainDb,-9);assert.deepEqual(adjustedVoiceLevels([-30,null,-38],{gainDb:7}),[-23,null,-31]);});
test("ambient limit scoped to mic and rate and invalidated",()=>{const m=new Map(),s={setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),removeItem:k=>m.delete(k)};assert.ok(saveAmbientGain(s,"mic",48000,{max:-42,pass:true}));assert.equal(loadAmbientGain(s,"mic",48000),4);assert.equal(loadAmbientGain(s,"mic",44100),0);assert.equal(loadAmbientGain(s,"other",48000),0);assert.ok(!saveGain(s,"mic",48000,calibrateGain(points(-30),18)));clearAmbientGain(s);assert.equal(loadAmbientGain(s,"mic",48000),0);});

test("display volume percentage relative to original amplitude",()=>{assert.equal(boostPercent(0),100);assert.equal(boostPercent(-6),50);assert.equal(boostPercent(6.020599913279624),200);assert.equal(boostPercent(3),141);});

test("quiet active seconds fail even when upper percentile is in range",()=>{
 const p=Array.from({length:800},(_,i)=>({time:i/20,peak:Math.floor(i/20)%5===0?-36:-27,level:Math.floor(i/20)%5===0?-46:-37}));
 const c=calibrateGain(p,7.5);assert.equal(c.gainDb,7.5);assert.equal(c.status,"quiet");assert.ok(c.adjusted>=-24);
 assert.equal(calibrateGain(p,18).status,"good");
});
test("silent seconds do not fail otherwise suitable speech",()=>{
 const p=points(-20,100);p.push(...Array.from({length:20},(_,i)=>({time:5+i/20,peak:-85,level:-90})));
 assert.equal(calibrateGain(p,0).status,"good");
});
test("reduced playback gain must meet same active second criterion",()=>{
 const p=points(-30);const c=calibrateGain(p,18);assert.equal(voiceRangeStatus(c,5),"quiet");assert.equal(voiceRangeStatus(c,6),"good");
});

test("failed voice placement guidance is directional",()=>{assert.match(voiceFailureAdvice("quiet"),/closer/);assert.match(voiceFailureAdvice("high"),/farther/);assert.match(voiceFailureAdvice("overload"),/farther/);assert.match(voiceFailureAdvice("uncertain"),/Check/);assert.equal(voiceFailureAdvice("good"),"");});

test("two brief dips among forty seconds pass without extra gain",()=>{
 const p=Array.from({length:800},(_,i)=>({time:i/20,peak:[6,13].includes(Math.floor(i/20))?-34:-20,level:[6,13].includes(Math.floor(i/20))?-44:-30}));
 const c=calibrateGain(p,7);assert.equal(c.status,"good");assert.equal(c.gainDb,7);
 assert.equal(voiceRangeStatus(c,0),"good");
});
test("allow exactly four of forty quiet seconds, not five",()=>{
 const make=n=>Array.from({length:800},(_,i)=>({time:i/20,peak:Math.floor(i/20)<n?-30:-16,level:Math.floor(i/20)<n?-40:-26}));
 assert.equal(calibrateGain(make(4),0).status,"good");
 assert.equal(calibrateGain(make(5),0).status,"quiet");
});
test("pause tolerance never overrides clipping",()=>{
 const p=points(-20,800);p[5].peak=-.5;assert.equal(calibrateGain(p,7).status,"overload");
});


test("legacy ambient gain limit cannot authorize excessive boost",()=>{const s={getItem:()=>JSON.stringify({deviceId:"mic",sampleRate:48000,maxBoost:15})};assert.equal(loadAmbientGain(s,"mic",48000),0);});
