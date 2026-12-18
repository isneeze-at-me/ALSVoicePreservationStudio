/** Fixed digital recording gain calibration, not hardware gain or AGC.
 * Avoid amplifying pauses, do not conceal raw clipping. Gain is a proposed
 * fixed multiplier for the future recorder, not a change to OS settings.
 */
import {AMBIENT_LIMIT} from "./audio-quality.js?v=ambient-green-39";
export const MAX_BOOST=18, MAX_CUT=-24, TARGET=-12, PEAK_CEILING=-6;
export const MIN_FRAMES=40;
// Judge one-second peaks shown in the graph. Allow up to 10% quiet active
// seconds for natural pauses; never tolerate overload or excessive peaks.
export const MIN_IN_RANGE_FRACTION=0.9;
export function voiceRangeStatus(calibration,gainDb=calibration.gainDb){
 if(calibration.typical===null)return calibration.status;
 if(calibration.peak+gainDb>PEAK_CEILING+1e-6)return "high";
 return calibration.requiredActivePeak+gainDb<-24-1e-6?"quiet":"good";
}
export function calibrateGain(points,maxBoost=0){
 const limit=Number.isFinite(maxBoost)?Math.max(0,Math.min(MAX_BOOST,maxBoost)):0;
 const data=points.filter(p=>Number.isFinite(p.peak)&&Number.isFinite(p.level));
 const usable=data.filter(p=>p.peak>-65&&p.level>-75);
 const peak=data.length?Math.max(...data.map(p=>p.peak)):-90;
 if(data.some(p=>p.clipped)||peak>=-1)return {status:"overload",gainDb:0,peak,typical:null};
 // At least two seconds of sampled activity, distributed across two seconds,
 // to avoid calibrating to one click or isolated burst.
 if(usable.length<MIN_FRAMES||new Set(usable.map(p=>Math.floor(p.time))).size<2)return {status:"uncertain",gainDb:0,peak,typical:null};
 const sorted=usable.map(p=>p.peak).sort((a,b)=>a-b);
 const typical=sorted[Math.floor((sorted.length-1)*.9)];
 const seconds=new Map();
 for(const p of data){if(!Number.isFinite(p.time))continue;const second=Math.floor(p.time);seconds.set(second,Math.max(seconds.get(second)??-90,p.peak));}
 const activePeaks=[...seconds.values()].filter(v=>v>-65).sort((a,b)=>a-b);
 // At most floor(10% of active seconds) may be below the lower bound.
 const allowedQuiet=activePeaks.length-Math.ceil(activePeaks.length*MIN_IN_RANGE_FRACTION);
 const requiredActivePeak=activePeaks[allowedQuiet];
 const desired=Math.max(TARGET-typical,-24-requiredActivePeak);
 const gainDb=Math.max(MAX_CUT,Math.min(limit,desired,PEAK_CEILING-peak));
 const adjusted=typical+gainDb;
 const calibration={gainDb,peak,typical,adjusted,requiredActivePeak};
 return {...calibration,status:voiceRangeStatus(calibration)};
}
const KEY="alsvoice-recording-gain-v1";
export function clearGain(storage){try{storage.removeItem(KEY);return true;}catch{return false;}}
export function saveGain(storage,deviceId,sampleRate,result){
 if(!deviceId||!Number.isFinite(sampleRate)||result.status!=="good"||!Number.isFinite(result.gainDb)||result.gainDb<MAX_CUT||result.gainDb>MAX_BOOST||result.gainDb>loadAmbientGain(storage,deviceId,sampleRate))return false;
 try{storage.setItem(KEY,JSON.stringify({deviceId,sampleRate,gainDb:result.gainDb}));return true;}catch{return false;}
}
export function loadGain(storage,deviceId,sampleRate){
 try{const p=JSON.parse(storage.getItem(KEY)||"null");return deviceId&&p?.deviceId===deviceId&&p.sampleRate===sampleRate&&Number.isFinite(p.gainDb)&&p.gainDb>=MAX_CUT&&p.gainDb<=MAX_BOOST&&p.gainDb<=loadAmbientGain(storage,deviceId,sampleRate)?p.gainDb:0;}catch{return 0;}
}
/** Fixed gain on a separate copy. No limiter or clipping concealment.
 * Return original-level copy if gain would clip any sample. */
export function applyGain(samples,gainDb){
 if(!Number.isFinite(gainDb)||gainDb<MAX_CUT||gainDb>MAX_BOOST)return new Float32Array(samples);
 const gain=10**(gainDb/20);
 for(const x of samples)if(!Number.isFinite(x)||Math.abs(x*gain)>=1)return new Float32Array(samples);
 return Float32Array.from(samples,x=>x*gain);
}

// Only a reliable measured ambient interval may authorize positive gain.
// Use the maximum measured RMS, not the mean. Round down to a tenth of a dB.
const AMBIENT_KEY="alsvoice-ambient-gain-limit-v1";
export function ambientGainLimit(result){
 if(!result||result.uncertain||!result.pass||!Number.isFinite(result.max)||result.max<=-85||result.max>AMBIENT_LIMIT)return 0;
 return Math.min(MAX_BOOST,Math.max(0,Math.floor((AMBIENT_LIMIT-result.max)*10)/10));
}
export function clearAmbientGain(storage){try{storage.removeItem(AMBIENT_KEY);return true;}catch{return false;}}
export function saveAmbientGain(storage,deviceId,sampleRate,result){
 if(!deviceId||!Number.isFinite(sampleRate)||!result||result.uncertain||!result.pass)return false;
 try{storage.setItem(AMBIENT_KEY,JSON.stringify({deviceId,sampleRate,maxBoost:ambientGainLimit(result),ambientLimit:AMBIENT_LIMIT}));return true;}catch{return false;}
}
export function loadAmbientGain(storage,deviceId,sampleRate){
 try{const p=JSON.parse(storage.getItem(AMBIENT_KEY)||"null");return deviceId&&p?.deviceId===deviceId&&p.sampleRate===sampleRate&&p.ambientLimit===AMBIENT_LIMIT&&Number.isFinite(p.maxBoost)&&p.maxBoost>=0&&p.maxBoost<=MAX_BOOST?p.maxBoost:0;}catch{return 0;}
}
export function adjustedVoiceLevels(levels,calibration){
 return levels.map(v=>v===null?null:Math.max(-90,Math.min(0,v+(calibration?.gainDb||0))));
}

// Linear amplitude relative to original volume (100%), not system volume.
export function boostPercent(db){return Number.isFinite(db)?Math.round(100*10**(db/20)):100;}

// Give placement guidance only after the permitted gain adjustment fails.
export function voiceFailureAdvice(status){
 switch(status){
 case "quiet":return "Move the microphone closer to your mouth and repeat the ambient noise and voice tests. Speak naturally.";
 case "high":case "overload":return "Move the microphone farther away from your mouth and repeat the ambient noise and voice tests.";
 case "uncertain":return "Check that your microphone is working. Repeat the ambient noise and voice tests when comfortable.";
 default:return "";
 }
}

