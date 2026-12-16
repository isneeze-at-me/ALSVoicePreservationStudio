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
    if(noise.median>-40) tips.push("Background sound is relatively strong in this microphone signal. If comfortable, reduce avoidable sound or bring the microphone closer. Keep medical equipment running.");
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
