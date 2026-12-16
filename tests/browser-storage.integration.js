/** Run in a real browser on localhost. Synthetic data only; isolated DB.
 * See docs/RECORDING-STORAGE.md for instructions. */
import {openRecordingStore,newLocalId,LEASE_MS} from "../public/src/recording-storage.js";
export async function runStorageIntegration(){
 const name="alsvoice-storage-test-"+newLocalId();let now=1000;
 const options={name,clock:()=>now};
 const a=await openRecordingStore(options),b=await openRecordingStore(options);
 const check=(condition,message)=>{if(!condition)throw Error(message);};
 const rejects=async(fn,code)=>{try{await fn();}catch(e){check(e.code===code,"Expected "+code+", got "+e.code);return;}throw Error("Expected rejection "+code);};
 try{
  check(await a.probe(),"Probe failed");
  const {manifest,owner}=await a.begin({sampleRate:44100,gainDb:4});
  const id=manifest.id;
  await rejects(()=>b.begin({sampleRate:48000}),"busy");
  const chunk=new ArrayBuffer(8);new DataView(chunk).setInt16(0,123,true);
  await a.append(id,owner,0,chunk);
  await rejects(()=>a.append(id,owner,0,chunk),"sequence");
  check((await b.get(id)).frames===4,"Atomic frame count");
  check(new DataView((await b.readChunk(id,0)).pcm).getInt16(0,true)===123,"PCM round trip");
  a.close(); // Simulated interrupted writer, second connection remains.
  now+=LEASE_MS+1;
  await rejects(()=>b.begin({sampleRate:48000}),"recovery-required");
  const recovered=await b.recover();
  check(recovered.status==="interrupted"&&recovered.bytes===8,"Recovery preserved audio");
  await rejects(()=>b.append(id,owner,1,chunk),"lease");
  const next=await b.begin({sampleRate:48000});
  await b.append(next.manifest.id,next.owner,0,chunk);
  await b.finish(next.manifest.id,next.owner);
  check((await b.list()).length===2,"Both recordings retained");
  return "Storage integration passed";
 }finally{a.close();b.close();await new Promise((resolve,reject)=>{const q=indexedDB.deleteDatabase(name);q.onsuccess=resolve;q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error("Test database blocked"));});}
}
