/** Non-destructive recovery. The store transaction rechecks lease ownership;
 * a stale view cannot override an active writer. No audio is deleted. */
export async function recoverySnapshot(store){
 const lock=await store.captureState(),items=await store.list();
 return {lock,recovered:items.filter(m=>m.status==="interrupted"),orphaned:items.filter(m=>m.status==="recording"&&m.id!==lock?.recordingId)};
}
export async function recoverSavedAudio(store){
 const lock=await store.captureState();
 if(!lock)return null;
 if(lock.live)throw Error("A recording may still be active. Close the recording tab if it is no longer needed, then check again.");
 return store.recover();
}
/** New recovery path validates chunks and recovers orphaned drafts atomically. */
export async function recoverInterruptedAudio(store){
 return store.recoverInterrupted();
}
export function recordingDuration(m){
 if(!Number.isFinite(m?.sampleRate)||m.sampleRate<=0||!Number.isSafeInteger(m.frames)||m.frames<0)return "Unknown duration";
 const seconds=Math.floor(m.frames/m.sampleRate),h=Math.floor(seconds/3600),min=Math.floor(seconds/60)%60,s=seconds%60;
 return (h?h+":":"")+String(min).padStart(2,"0")+":"+String(s).padStart(2,"0");
}
