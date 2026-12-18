/** Lightweight local signal analysis; no audio recording or persistence.
 * Each frame supplies digital PCM samples in [-1,1]. Retain only aggregate statistics.
 * Thresholds are advisory engineering heuristics, not calibrated SPL or clinical measures.
 */
export const dbfs = amplitude => 20*Math.log10(Math.max(0.0000316227766, Math.abs(amplitude)));
export function frameStats(samples) {
  let energy=0, peak=0, clipped=0;
  for(const sample of samples) {
    const a=Math.abs(sample);
    if(!Number.isFinite(a)) continue;
    energy+=a*a; peak=Math.max(peak,a); if(a>=0.999) clipped++;
  }
  return {rms:Math.sqrt(energy/Math.max(1,samples.length)),peak,clipped};
}
export function summarize(frames) {
  if(!frames.length) return null;
  const levels=frames.map(f=>dbfs(f.rms)).sort((a,b)=>a-b);
  const q=p=>levels[Math.floor((levels.length-1)*p)];
  return {median:q(.5), upper:q(.9), peak:dbfs(Math.max(...frames.map(f=>f.peak))), clipped:frames.some(f=>f.clipped>0), frames:frames.length};
}
export function advice(noise,voice) {
  const tips=[];
  if(noise) {
    if(noise.median>AMBIENT_LIMIT) tips.push("Background sound is relatively strong in this microphone signal. If comfortable, reduce avoidable sound or bring the microphone closer. Keep medical equipment running.");
    else if(noise.median<=-85) tips.push("The noise reading is extremely low. The microphone may be muted, gated or using noise suppression. Check your speaking level to confirm it is working.");
    else tips.push("Background sound appears relatively low in this microphone signal.");
  }
  if(voice) {
    if(voice.clipped || voice.peak>=-1) tips.push("The signal reached or approached its digital limit. If possible, reduce microphone input gain or move it slightly farther away. Do not change how you speak.");
    else if(voice.peak < -30) tips.push("The captured signal is quiet. Try placing the microphone closer or raising input gain if available. Speak naturally; do not push your voice.");
    else tips.push("The measured peaks have headroom below the digital limit.");
    if(noise && noise.median>-85) {
      const gap=voice.upper-noise.median;
      if(gap<10) tips.push("Speaking and background levels are close in these checks. Try reducing avoidable noise or moving the microphone closer, then repeat. You can continue regardless.");
      else if(gap<20) tips.push("Your speaking check is above the background level, but a clearer separation may help.");
      else tips.push("The speaking check shows a useful level difference from background sound.");
    }
  }
  return tips;
}

/** Ambient criterion: select a contiguous ten-second interval from a complete
 * fifteen-second capture. Minimize the maximum observed short-window RMS,
 * then the mean linear energy of the observations. Never splice quiet seconds.
 * Use half-open intervals [start,end); evaluate at observed sample boundaries.
 * -38 dBFS is an advisory digital threshold, not calibrated room SPL.
 */
export const AMBIENT_LIMIT=-38;
export const TEST_SECONDS=10;
export const AMBIENT_SECONDS=15;
export function ambientResult(points) {
  const data=points.filter(p=>Number.isFinite(p.time)&&Number.isFinite(p.level)&&p.time>=0&&p.time<AMBIENT_SECONDS).sort((a,b)=>a.time-b.time);
  const covered=(samples,start,length)=> {
    const counts=Array(length).fill(0);
    for(const p of samples) {const i=Math.floor(p.time-start);if(i>=0&&i<length)counts[i]++;}
    return counts.every(n=>n>=5);
  };
  if(!covered(data,0,AMBIENT_SECONDS))return null;
  const last=AMBIENT_SECONDS-TEST_SECONDS;
  // A window's membership changes at an observation entering or leaving it.
  // Include both sides of each boundary, with a tiny epsilon for half-open intervals.
  const candidates=new Set([0,last]);
  for(const p of data)for(const edge of [p.time,p.time-TEST_SECONDS])for(const offset of [-0.000001,0,0.000001])if(edge+offset>=0&&edge+offset<=last)candidates.add(edge+offset);
  let best=null;
  for(const start of [...candidates].sort((a,b)=>a-b)){
    const window=data.filter(p=>p.time>=start&&p.time<start+TEST_SECONDS);
    if(!covered(window,start,TEST_SECONDS))continue;
    const max=Math.max(...window.map(p=>p.level));
    const energy=window.reduce((sum,p)=>sum+10**(p.level/10),0)/window.length;
    // Prefer a measurable signal over a seemingly muted interval.
    const uncertain=max<=-85;
    if(!best||Number(uncertain)<Number(best.uncertain)||
      (uncertain===best.uncertain&&(max<best.max||(max===best.max&&energy<best.energy)))){
      const levels=Array(TEST_SECONDS).fill(-90);
      for(const p of window){const i=Math.floor(p.time-start);if(i>=0&&i<TEST_SECONDS)levels[i]=Math.max(levels[i],p.level);}
      best={start,end:start+TEST_SECONDS,levels,max,energy,uncertain,pass:!uncertain&&max<=AMBIENT_LIMIT};
    }
  }
  return best;
}

/** Voice check: use upper-percentile frame peaks instead of average volume
 * so natural pauses do not dominate. All thresholds are advisory.
 * A single transient alone is not enough to establish a useful signal.
 */
export const VOICE_SECONDS=40;
export const VOICE_LOW=-24;
export const VOICE_HIGH=-6;
export const VOICE_CLIP=-1;
export function voiceResult(points){
 const data=points.filter(p=>Number.isFinite(p.time)&&p.time>=0&&p.time<VOICE_SECONDS&&Number.isFinite(p.peak)&&Number.isFinite(p.level));
 if(data.length<10)return null;
 const levels=Array.from({length:Math.max(1,Math.ceil(Math.max(...data.map(p=>p.time))+.000001))},()=>null);
 for(const p of data){const i=Math.floor(p.time);levels[i]=levels[i]===null?p.peak:Math.max(levels[i],p.peak);}
 const peak=Math.max(...data.map(p=>p.peak));
 const audible=data.filter(p=>p.peak>-65&&p.level>-75);
 const sorted=audible.map(p=>p.peak).sort((a,b)=>a-b);
 const typical=sorted.length?sorted[Math.floor((sorted.length-1)*.9)]:null;
 const clipped=data.some(p=>p.clipped);
 const verdict=clipped||peak>=VOICE_CLIP?"overload":audible.length<5?"uncertain":typical<VOICE_LOW?"quiet":peak>VOICE_HIGH?"high":"good";
 return {levels,peak,typical,clipped,verdict};
}

// Visual zones are independent of the inclusive -38 dBFS passing criterion.
export function ambientZone(level){return level<-39?"green":level<-30?"yellow":"red";}

// Voice meter uses the existing advisory peak target; clipping is a separate warning.
export function voiceZone(level){return level<VOICE_LOW?"yellow":level<=VOICE_HIGH?"green":"red";}

