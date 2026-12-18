/** Comparable octave-band energies from the saved ambient spectrum and PCM
 * inspection windows. Only detection uses these measurements, not the audio.
 */
import {FFT_SIZE,noisePower} from "./noise-reduction.js?v=spectral-edge-1";
const edges=[0,80,160,320,640,1280,2560,5120,10240,20480,Infinity];
const db=p=>10*Math.log10(Math.max(1e-12,p));
export function bandPowers(power,rate,length=FFT_SIZE){
 const bands=new Float64Array(edges.length-1),scale=1/(FFT_SIZE*length*.375);
 for(let k=0,b=0;k<power.length;k++){
  while(k*rate/FFT_SIZE>=edges[b+1])b++;
  bands[b]+=power[k]*(k===0||k===FFT_SIZE/2?1:2)*scale;
 }
 return bands;
}
export function ambientBands(power,rate){
 // A shorter inspection window spreads a narrow tone across nearby FFT
 // bins. Project the calibration through the corresponding Hann lobe so
 // low-rate recordings don't mistake window leakage for new speech.
 const length=Math.min(FFT_SIZE,Math.round(rate*.05));
 if(length===FFT_SIZE)return Array.from(bandPowers(power,rate),db);
 const sinc=x=>Math.abs(x)<1e-9?1:Math.sin(Math.PI*x)/(Math.PI*x);
 const radius=Math.ceil(4*FFT_SIZE/length),weights=[];
 for(let d=-radius;d<=radius;d++){
  const x=d*length/FFT_SIZE;
  weights.push((.5*sinc(x)+.25*sinc(x-1)+.25*sinc(x+1))**2);
 }
 const norm=weights.reduce((a,b)=>a+b,0),projected=new Float64Array(power.length);
 for(let k=0;k<power.length;k++)for(let d=-radius;d<=radius;d++){
  let j=k+d;if(j<0)j=-j;if(j>=power.length)j=2*(power.length-1)-j;
  if(j>=0&&j<power.length)projected[k]+=power[j]*weights[d+radius]/norm;
 }
 return Array.from(bandPowers(projected,rate),db);
}
export function windowBands(samples,rate){
 // Use overlapping full FFT blocks at high rates so every sample is
 // represented with the calibration resolution. At low rates the shorter Hann window is zero-padded.
 const parts=Math.max(1,Math.ceil(samples.length/FFT_SIZE)),sum=new Float64Array(edges.length-1);
 for(let p=0;p<parts;p++){
  const length=Math.min(samples.length,FFT_SIZE),start=parts===1?0:Math.round(p*(samples.length-length)/(parts-1)),block=samples.subarray(start,start+length);
  const powers=bandPowers(noisePower(block,{short:true}),rate,block.length);
  for(let b=0;b<sum.length;b++)sum[b]+=powers[b]/parts;
 }
 return Array.from(sum,db);
}
export function spectralEndpoints(windows,reference,rate){
 if(windows.length<3||!Array.isArray(reference)||reference.length!==edges.length-1||!reference.every(Number.isFinite))return null;
 const usable=reference.map((_,b)=>edges[b]<Math.min(10240,rate/2)&&edges[b+1]>80);
 const q=(a,p)=>[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)*p)];
 // Assess the two edges independently: the background can change during
 // a recording. Adapt only modestly upward from the actual ambient test,
 // so sustained speech at the edge cannot become a new noise reference.
 function edgeActivity(edge){
  const local=reference.map((_,b)=>edge.map(w=>w[b]));
  const middle=local.map(a=>q(a,.5)),upper=local.map(a=>q(a,.8)),lower=local.map(a=>q(a,.2));
  const matches=usable.filter(Boolean).length&&usable.filter((u,b)=>u&&Math.abs(middle[b]-reference[b])<=10).length;
  // If the environment no longer resembles the calibration, do not use
  // spectral evidence to override the conservative level detector.
  if(matches<Math.ceil(usable.filter(Boolean).length*.6))return null;
  const thresholds=reference.map((r,b)=>{
   const floor=Math.max(-90,Math.min(r+4,Math.max(r-6,upper[b])));
   // Low-frequency rumble can vary by many dB with almost no speech-band
   // change. Require a larger excess in those variable bands only.
   return floor+(b<2&&upper[b]-lower[b]>7?12:5);
  });
  const activity=windows.map(w=>{
   const excess=w.map((v,b)=>usable[b]?v-thresholds[b]:-Infinity);
   // One distinct band or simultaneous smaller rises in multiple bands.
   const speech=excess.slice(0,7),high=excess.slice(7);
   return {strong:speech.some(v=>v>=3),weak:speech.filter(v=>v>=0).length>=2||speech.some(v=>v>=1),high:high.some(v=>v>=1)};
  });
  const active=activity.map((a,i)=>{
   if(a.strong&&(activity[i-1]?.weak||activity[i+1]?.weak||activity[i-2]?.weak||activity[i+2]?.weak))return true;
   // A short high-frequency tick is common microphone noise. Sustained
   // high-band evidence can still be breathy speech, even without voicing.
   if(a.high&&((activity[i-1]?.high&&activity[i-2]?.high&&activity[i-3]?.high)||(activity[i-1]?.high&&activity[i+1]?.high&&activity[i+2]?.high)||(activity[i-2]?.high&&activity[i-1]?.high&&activity[i+1]?.high)||(activity[i+1]?.high&&activity[i+2]?.high&&activity[i+3]?.high)))return true;
   // Preserve sustained faint speech even if only one band is elevated.
   return a.weak&&((activity[i-1]?.weak&&activity[i-2]?.weak)||(activity[i-1]?.weak&&activity[i+1]?.weak)||(activity[i+1]?.weak&&activity[i+2]?.weak));
  });
  const first=active.indexOf(true),last=active.lastIndexOf(true);
  return first<0?null:{first,last};
 }
 const n=Math.min(windows.length,20);
 return {head:edgeActivity(windows.slice(0,n)),tail:edgeActivity(windows.slice(-n))};
}
