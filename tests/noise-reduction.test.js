import test from "node:test";
import assert from "node:assert/strict";
import {FFT_SIZE,MIN_GAIN,noisePower,buildProfile,validProfile,gentleGain,enhanceMono} from "../public/src/noise-reduction.js";
import {saveNoiseProfile,loadNoiseProfile,clearNoiseProfile} from "../public/src/noise-preference.js";
const rate=48000,id="mic-test";
const tone=Float32Array.from({length:FFT_SIZE},(_,i)=>.03*Math.sin(2*Math.PI*32*i/FFT_SIZE));
const power=noisePower(tone);
const frames=Array.from({length:200},(_,i)=>({time:i/20,power}));
const profile=buildProfile(frames,0,10,rate,id);
const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
test("profile uses selected time interval and validates finite bounded values",()=>{assert.ok(validProfile(profile));assert.equal(buildProfile(frames,9.9,10,rate,id),null);assert.equal(validProfile({...profile,power:[Infinity]}),false);});
test("gain is capped and defaults to unity without background",()=>{assert.equal(gentleGain(1,0),1);assert.equal(gentleGain(1,100),MIN_GAIN);assert.ok(gentleGain(100,1)>.99);});
test("off and mismatched input bypass without modifying original",()=>{const original=tone.slice();for(const options of [{},{enabled:true,profile,sampleRate:44100,deviceId:id},{enabled:true,profile,sampleRate:rate,deviceId:"other"}]){const out=enhanceMono(tone,options);assert.deepEqual(out,original);assert.notEqual(out,tone);}assert.deepEqual(tone,original);});
test("gentle filtering attenuates matching steady noise without altering source",()=>{const input=Float32Array.from({length:FFT_SIZE*8},(_,i)=>tone[i%FFT_SIZE]);const original=input.slice();const output=enhanceMono(input,{enabled:true,profile,sampleRate:rate,deviceId:id});assert.equal(output.length,input.length);assert.deepEqual(input,original);const ratio=rms(output)/rms(input);assert.ok(ratio<.3&&ratio>MIN_GAIN*.95,ratio);});
test("session calibration stored on save and cleared on retest",()=>{const data=new Map();const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};assert.equal(loadNoiseProfile(storage),null);assert.ok(saveNoiseProfile(storage,profile));assert.deepEqual(loadNoiseProfile(storage),profile);assert.ok(clearNoiseProfile(storage));assert.equal(loadNoiseProfile(storage),null);});

test("steady broadband noise is suppressed with smooth time and frequency gain (no rapidly flickering spectral holes)",()=>{
 let seed=123;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)*2-1;
 const input=Float32Array.from({length:rate*4},()=>.009*random());
 // Use independent noise observations from a full calibration interval.
 const calibration=Float32Array.from({length:rate*3},()=>.009*random()),observations=[];
 for(let i=0;i+FFT_SIZE<=calibration.length;i+=FFT_SIZE/2)observations.push({time:i/rate,power:noisePower(calibration.subarray(i,i+FFT_SIZE))});
 const p=buildProfile(observations,0,3,rate,id),output=enhanceMono(input,{enabled:true,profile:p,sampleRate:rate,deviceId:id});
 const gains=[];
 for(let i=rate;i+FFT_SIZE<input.length;i+=FFT_SIZE/2){
  const a=noisePower(input.subarray(i,i+FFT_SIZE)),b=noisePower(output.subarray(i,i+FFT_SIZE));
  gains.push(Array.from(a.slice(10,420),(x,k)=>10*Math.log10(Math.max(1e-12,b[k+10])/Math.max(1e-12,x))));
 }
 const frequency=[],time=[];
 for(let i=0;i<gains.length;i++)for(let k=0;k<gains[i].length;k++){
  if(k)frequency.push(Math.abs(gains[i][k]-gains[i][k-1]));
  if(i)time.push(Math.abs(gains[i][k]-gains[i-1][k]));
 }
 const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
 assert.ok(20*Math.log10(rms(input)/rms(output))>=7);
 assert.ok(median(frequency)<1.3,"frequency gain roughness");
 assert.ok(median(time)<1.3,"temporal gain roughness");
});
