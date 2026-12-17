import {validProfile} from "./noise-reduction.js?v=mic-repair-1";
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
export async function saveLatestAmbient(audio,profile,capturedAt,{open=openRecordingStore,result}={}){
 if(!validProfile(profile)||!profile.deviceId||!(audio instanceof Blob)||!audio.size)return false;
 const db=await open();try{return await db.saveAmbientSample({audio,profile,capturedAt,...(result?{result}: {})});}finally{db.close();}
}
