import {hasUsableAmbientSample} from "./ambient-sample.js?v=mic-repair-1";
import {ambientGainLimit} from "./voice-gain.js?v=storage-validation-1";
import {openRecordingStore} from "./recording-storage.js?v=mic-repair-1";
export function hasVoiceSample(v){
 return Boolean(v&&Number.isFinite(v.capturedAt)&&typeof v.deviceId==="string"&&v.deviceId.length>0&&Number.isInteger(v.sampleRate)&&v.sampleRate>=8000&&v.sampleRate<=192000&&v.calibration?.status==="good"&&Number.isFinite(v.calibration.gainDb)&&v.calibration.gainDb>=-24&&v.calibration.gainDb<=18&&Number.isFinite(v.ambientCapturedAt)&&v.ambientCapturedAt<=v.capturedAt);
}
export function ambientLimitFor(sample,deviceId,rate){
 return hasUsableAmbientSample(sample)&&sample.profile.deviceId===deviceId&&sample.profile.sampleRate===rate?ambientGainLimit(sample.result):0;
}
/** A voice test belongs to the current ambient calibration, not merely the
 * same hardware. A replacement ambient test requires a fresh voice check. */
export function testsReady(tests,deviceId,rate){
 const a=tests?.ambient,v=tests?.voice;
 if(!hasUsableAmbientSample(a)||!hasVoiceSample(v)||a.capturedAt!==v.ambientCapturedAt||a.profile.deviceId!==v.deviceId||a.profile.sampleRate!==v.sampleRate||v.calibration.gainDb>ambientLimitFor(a,v.deviceId,v.sampleRate))return false;
 return deviceId===undefined?true:deviceId===v.deviceId&&rate===v.sampleRate;
}
export async function readCalibrationTests(){const db=await openRecordingStore();try{return await db.getCalibrationTests();}finally{db.close();}}
export async function saveLatestVoice(sample){if(!hasVoiceSample(sample))return false;const db=await openRecordingStore();try{const a=await db.getAmbientSample();if(!testsReady({ambient:a,voice:sample}))return false;return await db.saveVoiceSample(sample);}finally{db.close();}}

