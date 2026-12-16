/** Quantize Web Audio floats to original signed 16-bit little-endian PCM.
 * No gain, gating, noise removal, resampling or playback amplification.
 */
export function pcmSample(value){
 if(!Number.isFinite(value))return 0;
 const x=Math.max(-1,Math.min(1,value));
 return Math.round(x*(x<0?32768:32767));
}
export function pcmMetrics(buffer){
 const view=new DataView(buffer);let peak=0,sum=0,clipped=0;
 for(let i=0;i<view.byteLength;i+=2){
  const s=view.getInt16(i,true),x=s/(s<0?32768:32767);
  peak=Math.max(peak,Math.abs(x));sum+=x*x;if(Math.abs(x)>=.999)clipped++;
 }
 const frames=view.byteLength/2;
 return {frames,peak,rms:frames?Math.sqrt(sum/frames):0,clipped};
}
