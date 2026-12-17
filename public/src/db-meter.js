import {ambientZone,voiceZone} from "./audio-quality.js?v=ambient-green-39";
/** Display only: 24 segments across -60..0 dBFS. No filtering or gain. */
export const METER_SEGMENTS=24;
export const METER_STEP=2.5;
export function meterPeakDb(peak){return Number.isFinite(peak)&&peak>0?20*Math.log10(peak):-90;}
export function meterSegment(level,index,mode="voice"){
 const lower=-60+index*METER_STEP,upper=lower+METER_STEP;
 const lit=Number.isFinite(level)&&level>lower;
 // Classify the portion actually illuminated, including partial boundary segments.
 const value=Math.min(upper,Math.max(lower,level));
 return {lit,zone:(mode==="ambient"?ambientZone:voiceZone)(value)};
}
export function drawDbMeter(elements,level,mode="voice"){
 elements.forEach((el,index)=>{const s=meterSegment(level,index,mode);el.dataset.zone=s.zone;el.classList.toggle("lit",s.lit);});
}
