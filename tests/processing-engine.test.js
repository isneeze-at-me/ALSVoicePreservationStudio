import test from "node:test";import assert from "node:assert/strict";import {compressMono,shortenSilence,normalizeMono,renderEnhanced,profileFromSelection,refineNoiseProfile} from "../public/src/processing-engine.js";
const rate=8000;
test("compressor attenuates sustained loud audio without modifying source",()=>{const s=new Float32Array(rate).fill(.8),o=compressMono(s,rate);assert.ok(o[rate-1]<.5);assert.ok(o[rate-1]>.39);assert.ok(Math.abs(s[rate-1]-.8)<1e-6);assert.ok(Math.abs(compressMono(new Float32Array(rate).fill(.02),rate)[rate-1]-.02)<1e-6);});
test("only exact long zero gaps shortened; low-level audio preserved",()=>{const s=new Float32Array(rate*7).fill(.0001);s.fill(0,rate,rate*6);const x=shortenSilence(s,rate);assert.equal(x.removed,rate*3);assert.equal(x.samples.length,rate*4);assert.equal(x.samples[0],s[0]);assert.equal(s.length,rate*7);});
test("normalization provides bounded gain without clipping",()=>{const s=new Float32Array(rate).fill(.02),x=normalizeMono(s,rate);assert.ok(x.gainDb>0&&x.gainDb<=18);assert.ok(x.samples[0]>s[0]);assert.ok(normalizeMono(new Float32Array(rate).fill(1),rate).gainDb<0);});
test("noise profile must come from explicit valid interval",()=>{const s=Float32Array.from({length:rate},(_,i)=>.01*Math.sin(i*.1));assert.throws(()=>profileFromSelection(s,rate,0,.1));assert.throws(()=>profileFromSelection(new Float32Array(rate),rate,0,1));assert.equal(profileFromSelection(s,rate,0,1).sampleRate,rate);});
test("real spectral processing reduces steady tone with selected profile",async()=>{const s=Float32Array.from({length:rate},(_,i)=>.03*Math.sin(i*.1)),before=s.slice();const w=await renderEnhanced(s,rate,{noise:true},{noiseStart:0,noiseEnd:1});const v=new DataView(await w.blob.arrayBuffer());let beforeE=0,afterE=0;for(let i=1000;i<7000;i++){beforeE+=s[i]**2;afterE+=(v.getInt16(44+i*2,true)/32768)**2;}assert.ok(afterE<beforeE*.9);assert.deepEqual(s,before);assert.equal(w.frames,s.length);});
test("all effects off yields original sample count and PCM",async()=>{const s=Float32Array.of(0,1,-1,.5),w=await renderEnhanced(s,rate,{});const v=new DataView(await w.blob.arrayBuffer());assert.equal(w.frames,4);assert.equal(v.getInt16(46,true),32767);assert.equal(v.getInt16(48,true),-32768);});

test("enabled edge trimming retains speech and internal pauses",async()=>{
 const s=new Float32Array(rate*12);s.fill(.15,rate*3,rate*4);s.fill(.2,rate*7,rate*8);
 const before=s.slice(),w=await renderEnhanced(s,rate,{edgeTrim:true}),v=new DataView(await w.blob.arrayBuffer());
 assert.equal(w.frames,rate*7-2400);assert.equal(w.removedSeconds,5.3);
 assert.equal(v.getInt16(44+6799*2,true),0);
 assert.ok(v.getInt16(44+6800*2,true)>0);
 assert.equal(v.getInt16(44+(rate*2)*2,true),0);
 assert.deepEqual(s,before);
});
test("edge trimming preserves already-short edges, very quiet unidentified audio and empty-signal recordings",async()=>{
 for(const s of [new Float32Array(rate*3).fill(.0002),new Float32Array(rate*3),Float32Array.from({length:rate*2},(_,i)=>i>=rate/2&&i<rate*1.5?.08:0)]){
  const w=await renderEnhanced(s,rate,{edgeTrim:true});assert.equal(w.frames,s.length);
 }
});
test("matching ambient threshold trims low background at edges and leaves quiet voice",async()=>{
 const s=new Float32Array(rate*8).fill(.01);s.fill(.06,rate*3,rate*5);
 const w=await renderEnhanced(s,rate,{edgeTrim:true},{ambientDb:-39});
 assert.equal(w.frames,rate*4-2400);
});

test("saved edge bounds stay fixed even when ambient threshold and effects change",async()=>{
 const s=new Float32Array(rate*10).fill(.008);s.fill(.15,rate*3,rate*7);
 const crop={sourceFrames:s.length,sampleRate:rate,startFrame:rate*2,endFrame:rate*8};
 for(const options of [{},{normalize:true},{compression:true},{normalize:true,compression:true},{silence:true}]){
  const w=await renderEnhanced(s,rate,{...options,edgeTrim:true},{edgeTrim:crop,ambientDb:-65});
  assert.equal(w.frames,rate*6);
 }
});

test("adaptive crop ignores background above the old ambient cap and isolated edge clicks",async()=>{
 const s=Float32Array.from({length:rate*10},(_,i)=>.024*Math.sin(i*.91));
 for(let i=rate*3;i<rate*7;i++)s[i]+=.16*Math.sin(i*.14);
 s[rate/4]=.9;s[rate*9+rate/2]=.9;
 const before=s.slice(),w=await renderEnhanced(s,rate,{edgeTrim:true},{ambientDb:-48});
 assert.equal(w.frames,rate*6-2400);assert.equal(w.removedSeconds,4.3);
 assert.deepEqual(s,before);
});
test("quiet speech near the noise floor is preserved if boundaries are uncertain",async()=>{
 const s=Float32Array.from({length:rate*8},(_,i)=>.01*Math.sin(i*.8));
 for(let i=rate*3;i<rate*5;i++)s[i]+=.009*Math.sin(i*.17);
 const w=await renderEnhanced(s,rate,{edgeTrim:true},{ambientDb:-44});
 assert.equal(w.frames,s.length);
});

test("edge trimming off restores original edges even with internal silence shortening enabled",async()=>{
 const s=new Float32Array(rate*16);s.fill(.15,rate*6,rate*7);s.fill(.15,rate*12,rate*13);
 const off=await renderEnhanced(s,rate,{edgeTrim:false}),on=await renderEnhanced(s,rate,{edgeTrim:true}),offAgain=await renderEnhanced(s,rate,{edgeTrim:false,silence:true});
 assert.equal(off.frames,s.length);assert.ok(on.frames<s.length);assert.equal(offAgain.frames,s.length-rate*3);
 const v=new DataView(await offAgain.blob.arrayBuffer());assert.equal(v.getInt16(44+rate*6*2,true),4915);
});
test("ambient distribution avoids mistaking quiet opening speech for silence after a loud calibration transient",async()=>{
 const s=Float32Array.from({length:rate*10},(_,i)=>.0045*Math.sin(i*.9));
 for(let i=rate*2;i<rate*3;i++)s[i]+=.012*Math.sin(i*.1);
 for(let i=rate*5;i<rate*7;i++)s[i]+=.15*Math.sin(i*.13);
 const old=await renderEnhanced(s,rate,{edgeTrim:true},{ambientDb:-20});
 const aware=await renderEnhanced(s,rate,{edgeTrim:true},{ambientDb:-20,ambientReference:{floorDb:-50,upperDb:-49}});
 assert.ok(aware.frames>old.frames);
 assert.equal(aware.frames,rate*6.7);
});

test("calibrated noise reduction measurably suppresses rumble, fans and hiss without reducing a distinct low or normal voice",async()=>{
 const rate=48000,tone=(i,h)=>Math.sin(2*Math.PI*h*i/rate);
 const energy=s=>10*Math.log10(s.reduce((a,x)=>a+x*x,0)/s.length);
 const projection=(s,h,start,end)=>{let a=0,b=0;for(let i=start;i<end;i++){a+=s[i]*tone(i,h);b+=s[i]*Math.cos(2*Math.PI*h*i/rate);}return 20*Math.log10(Math.hypot(a,b)*2/(end-start));};
 for(const kind of ["rumble","fan","hiss","mixed","lowvoice"]){
  let seed=123;const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32)*2-1;
  const bg=i=>kind==="rumble"||kind==="lowvoice"?.025*(.7+.3*tone(i,.8))*tone(i,32)+.001*rand():kind==="fan"?.012*tone(i,470)+.006*tone(i,940)+.002*rand():kind==="hiss"?.008*rand():.013*tone(i,50)+.007*tone(i,1000)+.003*rand();
  const calibration=Float32Array.from({length:rate*2},(_,i)=>bg(i)),profile=profileFromSelection(calibration,rate,0,2);
  const s=Float32Array.from({length:rate*4},(_,i)=>bg(i)+(i>=rate&&i<3*rate?(kind==="lowvoice"?.04*tone(i,75)+.016*tone(i,150):.035*tone(i,220)+.012*tone(i,660)):0));
  const before=s.slice(),w=await renderEnhanced(s,rate,{noise:true},{ambientProfile:profile}),data=new DataView(await w.blob.arrayBuffer()),o=Float32Array.from({length:s.length},(_,i)=>data.getInt16(44+2*i,true)/32768);
  const attenuation=energy(s.slice(3000,rate-3000))-energy(o.slice(3000,rate-3000));
  assert.ok(attenuation>=(kind==="hiss"?5:10),kind+" noise attenuation "+attenuation);
  const f=kind==="lowvoice"?75:220,change=projection(o,f,rate+1000,3*rate-1000)-projection(s,f,rate+1000,3*rate-1000);
  assert.ok(Math.abs(change)<1.5,kind+" voice change "+change);
  assert.equal(w.frames,s.length);assert.deepEqual(s,before);
 }
});

test("quiet ambient calibration cannot leave audible hiss untouched when both inspected edges contain the same recording noise",async()=>{
 const rate=32000;let seed=123;const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32)*2-1;
 const s=Float32Array.from({length:rate*10},(_,i)=>.007*random()+(i>=3*rate&&i<7*rate?.035*Math.sin(i*2*Math.PI*240/rate):0));
 const profile=profileFromSelection(s,rate,0,2);profile.power=profile.power.map(p=>p/1000);
 const edgeTrim={version:5,sourceFrames:s.length,sampleRate:rate,startFrame:Math.round(2.15*rate),endFrame:Math.round(7.85*rate),leadingSilenceFrames:3*rate,trailingSilenceFrames:3*rate};
 const before=s.slice(),old=await renderEnhanced(s,rate,{noise:true},{ambientProfile:profile}),fixed=await renderEnhanced(s,rate,{noise:true,edgeTrim:true},{ambientProfile:profile,edgeTrim});
 assert.equal(fixed.noiseReduction.refined,true);
 assert.ok(fixed.noiseReduction.audibleNoiseDb>=7,fixed.noiseReduction.audibleNoiseDb);
 assert.equal(fixed.frames,edgeTrim.endFrame-edgeTrim.startFrame);
 const actual=new DataView(await fixed.blob.arrayBuffer()),weak=new DataView(await old.blob.arrayBuffer());
 let eWeak=0,eFixed=0,voiceBefore=0,voiceAfter=0;
 for(let i=5000;i<18000;i++){eWeak+=(weak.getInt16(44+(i+edgeTrim.startFrame)*2,true)/32768)**2;eFixed+=(actual.getInt16(44+i*2,true)/32768)**2;}
 for(let i=rate*4;i<rate*6;i++){const tone=Math.sin(i*2*Math.PI*240/rate);voiceBefore+=s[i]*tone;voiceAfter+=actual.getInt16(44+(i-edgeTrim.startFrame)*2,true)/32768*tone;}
 assert.ok(10*Math.log10(eWeak/eFixed)>=7);
 assert.ok(Math.abs(20*Math.log10(Math.abs(voiceAfter/voiceBefore)))<1);
 assert.deepEqual(s,before);
 const one={...edgeTrim,endFrame:s.length,trailingSilenceFrames:0};
 const result=refineNoiseProfile(s,rate,profile,one);
 assert.ok(result.profile.power.every((p,k)=>p<=profile.power[k]*4));
 assert.equal(refineNoiseProfile(s,rate,profile,{...edgeTrim,version:4}).refined,false);
 const off=await renderEnhanced(s,rate,{edgeTrim:true,noise:false},{ambientProfile:profile,edgeTrim});
 assert.equal(off.noiseReduction,null);assert.equal(off.frames,fixed.frames);
});
