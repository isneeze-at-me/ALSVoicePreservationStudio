import {ambientBands} from "./ambient-spectrum.js?v=1";
import {validProfile,FFT_SIZE} from "./noise-reduction.js?v=mic-repair-1";
import {openRecordingStore} from "./recording-storage.js?v=mic-repair-1";
/** The raw Blob is retained locally; DSP uses the unencoded spectral profile
 * measured during the quietest continuous ten seconds of that same test. */
export function hasUsableAmbientSample(sample){
 return Boolean(sample&&sample.audio instanceof Blob&&sample.audio.size>0&&sample.audio.size<=16*1024*1024&&Number.isFinite(sample.capturedAt)&&validProfile(sample.profile)&&sample.profile.deviceId);
}
export function matchingAmbientProfile(sample,record){
 const p=sample?.profile;
 if(!hasUsableAmbientSample(sample)||!record?.microphoneId||p.deviceId!==record.microphoneId||p.sampleRate!==record.sampleRate)return null;
 return p;
}
/** Older recordings have no device identity. Only a new test explicitly
 * confirmed by the user for that recording can substitute for the missing ID.
 * The original manifest is never changed and a confirmation cannot transfer. */
export function inspectionAmbientProfile(sample,record){
 const matched=matchingAmbientProfile(sample,record);
 if(matched)return matched;
 if(!record?.microphoneId&&record?.id&&hasUsableAmbientSample(sample)&&sample.confirmedRecordingId===record.id&&sample.profile.sampleRate===record.sampleRate)return sample.profile;
 return null;
}
/** Use the actual quietest ten-second test's energy and robust median spectrum.
 * Parseval with the periodic Hann window (mean-square 3/8) converts the
 * unnormalized one-sided spectrum into a comparable RMS background estimate.
 * Per-second maximums provide a robust upper level without one isolated spike.
 */
export function ambientSilenceReference(sample,record){
 const profile=inspectionAmbientProfile(sample,record);
 if(!profile)return null;
 const power=profile.power,n=FFT_SIZE,energy=(power[0]+power.at(-1)+2*power.slice(1,-1).reduce((a,b)=>a+b,0))/(n*n*.375);
 const spectralDb=10*Math.log10(Math.max(1e-10,energy));
 const result=sample.result;
 const measuredDb=Number.isFinite(result?.energy)&&result.energy>0&&result.energy<=1?10*Math.log10(result.energy):null;
 const floorDb=Math.max(-100,Math.min(0,measuredDb===null?spectralDb:Math.min(measuredDb,spectralDb+3)));
 const levels=Array.isArray(result?.levels)?result.levels.filter(x=>Number.isFinite(x)&&x>=-100&&x<=0).sort((a,b)=>a-b):[];
 const upper=levels.length?levels[Math.floor((levels.length-1)*.8)]:Number.isFinite(result?.max)?result.max:floorDb+3;
 // Prevent noisy test transients or a later room change from raising the
 // reference arbitrarily far above the measured background.
 const alpha=Math.exp(-2*Math.PI*250/profile.sampleRate);
 const bandEnergy=power.reduce((sum,p,k)=>{
  const d=2*(1-Math.cos(2*Math.PI*k/n));
  const gain2=alpha*alpha*d/((1-alpha)**2+alpha*d);
  return sum+(k===0||k===n/2?1:2)*p*gain2**4;
 },0)/(n*n*.375);
 return {floorDb,upperDb:Math.max(floorDb,Math.min(0,floorDb+8,upper)),speechBandDb:10*Math.log10(Math.max(1e-10,bandEnergy)),bands:ambientBands(power,profile.sampleRate)};
}
export async function saveLatestAmbient(audio,profile,capturedAt,{open=openRecordingStore,result,confirmedRecordingId}={}){
 if(!validProfile(profile)||!profile.deviceId||!(audio instanceof Blob)||!audio.size)return false;
 const db=await open();try{return await db.saveAmbientSample({audio,profile,capturedAt,...(result?{result}: {}),...(/^[a-f0-9]{32}$/.test(confirmedRecordingId||"")?{confirmedRecordingId}:{})});}finally{db.close();}
}
