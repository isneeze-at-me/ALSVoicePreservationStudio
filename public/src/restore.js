import {readStudioZip} from "./zip-read.js";
import {sha256} from "./zip-store.js";
import {wavHeader,WAV_MAX_DATA} from "./wav-export.js";
import {recordingManifest,MAX_CHUNK_BYTES} from "./recording-storage.js?v=restore-1";
import {appearanceSettings} from "./backup.js";
const ensure=(ok,msg="Invalid backup metadata.")=>{if(!ok)throw Error(msg);};
const check=signal=>{if(signal?.aborted)throw Error("Restore cancelled.");};
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const readJSON=async(blob,max=4*1024*1024)=>{ensure(blob instanceof Blob&&blob.size>0&&blob.size<=max,"Invalid backup JSON.");return JSON.parse(await blob.text());};
const idPattern=/^[a-f0-9]{32}$/;
const backupIdPattern=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
function metadata(m){
 ensure(m&&idPattern.test(m.id)&&typeof m.title==="string"&&m.title.trim()===m.title&&["completed","interrupted"].includes(m.status)&&m.schemaVersion===1&&m.channels===1&&m.bitDepth===16&&m.encoding==="pcm-s16le"&&integer(m.frames,0,Number.MAX_SAFE_INTEGER/2)&&m.bytes===m.frames*2&&integer(m.chunkCount,0,m.frames)&&((m.frames===0)===(m.chunkCount===0))&&typeof m.approved==="boolean"&&(!m.approved||m.frames>0)&&Number.isFinite(m.updatedAt)&&Number.isFinite(m.createdAt)&&Number.isFinite(m.gainDb));
 return {...recordingManifest({id:m.id,title:m.title,sampleRate:m.sampleRate,gainDb:m.gainDb,microphoneId:m.microphoneId,now:m.createdAt}),status:m.status,updatedAt:m.updatedAt,approved:m.approved,frames:m.frames,bytes:m.bytes,chunkCount:m.chunkCount};
}
async function wavData(blob,m,frames){
 ensure(blob instanceof Blob&&integer(frames,1,WAV_MAX_DATA/2)&&blob.size===44+frames*2,"Invalid WAV length.");
 const expected=new Uint8Array(wavHeader(m.sampleRate,frames*2)),actual=new Uint8Array(await blob.slice(0,44).arrayBuffer());
 ensure(expected.every((v,i)=>v===actual[i]),"Unexpected WAV format.");return blob.slice(44);
}
export async function inspectBackup(files,{signal,onProgress=()=>{}}={}){
 ensure(files.length>0&&files.length<=10000,"Select all ZIP parts from one backup.");
 let identity=null,calibration=null,appearance=null,sharedSignature=null;const volumes=new Set(),records=new Map();
 for(const file of files){
  check(signal);onProgress(file.name||"ZIP");const entries=await readStudioZip(file,{signal}),manifest=await readJSON(entries.get("manifest.json"));
  ensure(manifest.format==="alsvoice-backup"&&manifest.version===1&&backupIdPattern.test(manifest.backupId)&&typeof manifest.createdAt==="string"&&Number.isFinite(Date.parse(manifest.createdAt))&&integer(manifest.volumes,1,10000)&&integer(manifest.volume,1,manifest.volumes)&&integer(manifest.recordingCount,0,10000)&&Array.isArray(manifest.files)&&Array.isArray(manifest.parts),"Unsupported Studio backup.");
  const key=JSON.stringify([manifest.backupId,manifest.createdAt,manifest.volumes,manifest.recordingCount]);
  if(!identity)identity={key,id:manifest.backupId,createdAt:manifest.createdAt,volumes:manifest.volumes,count:manifest.recordingCount};
  ensure(key===identity.key&&!volumes.has(manifest.volume),"Select exactly one copy of every part from the same backup.");volumes.add(manifest.volume);
  const hashes=new Map();
  for(const f of manifest.files){
   check(signal);const entry=entries.get(f.path);
   ensure(f.path!=="manifest.json"&&!hashes.has(f.path)&&entry&&f.bytes===entry.size&&/^[a-f0-9]{64}$/.test(f.sha256),"Missing or unexpected backup payload.");
   ensure(await sha256(entry)===f.sha256,"SHA-256 verification failed.");hashes.set(f.path,f.sha256);
  }
  ensure(hashes.size===entries.size-1,"Unexpected ZIP payload.");
  const shared=[...hashes].filter(([path])=>!path.startsWith("recordings/")).sort((a,b)=>a[0].localeCompare(b[0]));
  const sig=JSON.stringify(shared);
  if(sharedSignature===null){
   sharedSignature=sig;appearance=appearanceSettings(await readJSON(entries.get("settings.json"),4096));calibration={ambient:null,voice:null};
   const claimed=new Set(["settings.json","README.txt"]);
   if(entries.has("calibration/ambient.json")){
    const a=await readJSON(entries.get("calibration/ambient.json")),path=a.audioPath;
    ensure(typeof path==="string"&&/^calibration\/ambient\.[a-z0-9]+$/.test(path)&&typeof a.audioType==="string"&&a.audioType.length<=128&&Number.isFinite(a.capturedAt)&&a.profile&&typeof a.profile.deviceId==="string"&&a.profile.deviceId.length<=1024,"Invalid ambient calibration.");
    const audio=entries.get(path);ensure(audio&&audio.size>0&&audio.size<=16*1024*1024,"Missing ambient audio.");
    calibration.ambient={capturedAt:a.capturedAt,profile:a.profile,result:a.result,confirmedRecordingId:a.confirmedRecordingId,audio:audio.slice(0,audio.size,a.audioType)};claimed.add(path);claimed.add("calibration/ambient.json");
   }
   if(entries.has("calibration/voice.json")){const v=await readJSON(entries.get("calibration/voice.json"));ensure(Number.isFinite(v.capturedAt)&&typeof v.deviceId==="string"&&v.deviceId.length<=1024&&v.calibration&&typeof v.calibration==="object","Invalid voice calibration.");calibration.voice=v;claimed.add("calibration/voice.json");}
   ensure(shared.every(([path])=>claimed.has(path))&&entries.has("README.txt"),"Unknown backup content.");
  }else ensure(sig===sharedSignature,"Calibration or settings differ between backup parts.");
  const claimedAudio=new Set();
  for(const part of manifest.parts){
   const m=metadata(part.recording);let item=records.get(m.id);
   if(!item){item={m,parts:[],count:part.parts};records.set(m.id,item);}
   ensure(JSON.stringify(item.m)===JSON.stringify(m)&&item.count===part.parts,"Inconsistent recording metadata.");
   if(!m.frames){ensure(part.part===0&&part.parts===0&&part.audioPath===null&&!item.parts.length);item.parts.push({part:0,frames:0});continue;}
   ensure(integer(part.parts,1,10000)&&integer(part.part,1,part.parts)&&integer(part.startChunk,0,m.chunkCount-1)&&integer(part.endChunk,part.startChunk+1,m.chunkCount)&&typeof part.audioPath==="string"&&part.audioPath.startsWith("recordings/"+m.id+"/")&&part.audioPath.endsWith(".wav")&&!claimedAudio.has(part.audioPath));
   const data=await wavData(entries.get(part.audioPath),m,part.frames);claimedAudio.add(part.audioPath);item.parts.push({part:part.part,frames:part.frames,start:part.startChunk,end:part.endChunk,data});
  }
  ensure([...entries.keys()].filter(p=>p.startsWith("recordings/")).every(p=>claimedAudio.has(p)),"Unlisted recording file.");
 }
 ensure(volumes.size===identity.volumes&&records.size===identity.count,"Some backup ZIP parts are missing.");
 for(const item of records.values()){
  const {m,parts,count}=item;parts.sort((a,b)=>a.part-b.part);let end=0,frames=0;
  if(m.frames){ensure(parts.length===count,"Missing WAV part.");for(let i=0;i<parts.length;i++){const p=parts[i];ensure(p.part===i+1&&p.start===end,"Missing or duplicate WAV part.");end=p.end;frames+=p.frames;}ensure(end===m.chunkCount&&frames===m.frames,"Recording length mismatch.");}
  // PCM is re-chunked into bounded chunks, without changing samples.
  item.target={...m,chunkCount:parts.reduce((n,p)=>n+(p.data?Math.ceil(p.data.size/MAX_CHUNK_BYTES):0),0)};
 }
 return {identity,records:[...records.values()],calibration,appearance};
}
export async function restoreBackup(db,plan,{signal,onProgress=()=>{}}={}){
 check(signal);const {owner,ids,skipped}=await db.beginRestore(plan.records.map(r=>r.target));
 const accepted=new Set(ids);let committed=false;
 try{
  for(const item of plan.records){if(!accepted.has(item.m.id))continue;let sequence=0;onProgress(item.m.title);
   for(const p of item.parts){if(!p.data)continue;for(let offset=0;offset<p.data.size;offset+=MAX_CHUNK_BYTES){
    check(signal);const bytes=await p.data.slice(offset,offset+MAX_CHUNK_BYTES).arrayBuffer();check(signal);await db.appendRestore(owner,item.m.id,sequence++,bytes);
   }}
  }
  check(signal);const result=await db.finishRestore(owner,{backupId:plan.identity.id,createdAt:plan.identity.createdAt,...plan.calibration,appearance:plan.appearance});committed=true;return {...result,skipped};
 }finally{if(!committed)try{await db.cancelRestore(owner);}catch{/* staged chunks never become visible; retry can clean stale journal */}}
}
