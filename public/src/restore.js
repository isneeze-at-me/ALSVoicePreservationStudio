import {normalizeCategories} from "./categories.js?v=1";
import {validProfile} from "./noise-reduction.js";
import {readStudioZip} from "./zip-read.js?v=security-1";
import {sha256,JSON_LIMIT,ZIP_MAX_ENTRIES} from "./zip-store.js?v=security-1";
import {wavHeader,WAV_MAX_DATA} from "./wav-export.js";
import {recordingManifest,MAX_CHUNK_BYTES,MAX_TRANSCRIPTION_LENGTH,voiceCalibrationRecord} from "./recording-storage.js?v=categories-1";
import {appearanceSettings} from "./backup.js";
const ensure=(ok,msg="Invalid backup metadata.")=>{if(!ok)throw Error(msg);};
const check=signal=>{if(signal?.aborted)throw Error("Restore cancelled.");};
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const readJSON=async(blob,max=JSON_LIMIT)=>{ensure(blob instanceof Blob&&blob.size>0&&blob.size<=max,"Invalid backup JSON.");return JSON.parse(await blob.text());};
const idPattern=/^[a-f0-9]{32}$/;
const backupIdPattern=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const device=value=>typeof value==="string"&&value.length>0&&value.length<=1024;
const metric=value=>value===undefined||value===null||Number.isFinite(value);
function metricFields(source,names){const out={};for(const key of names){ensure(metric(source[key]),"Invalid calibration measurement.");if(source[key]!==undefined)out[key]=source[key];}return out;}
function levels(value,max){if(value===undefined)return undefined;ensure(Array.isArray(value)&&value.length<=max&&value.every(x=>x===null||Number.isFinite(x)),"Invalid calibration levels.");return value;}
function ambientHistory(a,audio){
 ensure(object(a)&&Number.isFinite(a.capturedAt)&&validProfile(a.profile)&&device(a.profile.deviceId)&&typeof a.audioType==="string"&&a.audioType.length<=128&&!/[^\x20-\x7e]/.test(a.audioType),"Invalid ambient calibration.");
 ensure(a.confirmedRecordingId===undefined||idPattern.test(a.confirmedRecordingId),"Invalid calibration recording ID.");
 const r=a.result;let result;
 if(r!==undefined){ensure(object(r)&&typeof r.pass==="boolean"&&typeof r.uncertain==="boolean"&&(r.overridden===undefined||typeof r.overridden==="boolean"),"Invalid ambient result.");result={...metricFields(r,["start","end","max","energy"]),levels:levels(r.levels,40),pass:r.pass,uncertain:r.uncertain,...(r.overridden===undefined?{}:{overridden:r.overridden})};}
 // Whitelist only fields understood by the Studio. Restored tests are historical.
 const profile={version:1,sampleRate:a.profile.sampleRate,deviceId:a.profile.deviceId,power:a.profile.power.slice()};
 return {capturedAt:a.capturedAt,profile,result,confirmedRecordingId:a.confirmedRecordingId,audio:audio.slice(0,audio.size,a.audioType)};
}
function voiceHistory(v){
 ensure(object(v)&&Number.isFinite(v.capturedAt)&&Number.isFinite(v.ambientCapturedAt)&&v.ambientCapturedAt<=v.capturedAt&&device(v.deviceId)&&integer(v.sampleRate,8000,192000)&&object(v.calibration)&&v.calibration.status==="good"&&Number.isFinite(v.calibration.gainDb)&&v.calibration.gainDb>=-24&&v.calibration.gainDb<=18,"Invalid voice calibration.");
 const c=v.calibration,r=v.result;
 ensure(object(r)&&(r.verdict===undefined||["good","quiet","high","overload","uncertain"].includes(r.verdict))&&(r.clipped===undefined||typeof r.clipped==="boolean"),"Invalid voice result.");
 return voiceCalibrationRecord({capturedAt:v.capturedAt,ambientCapturedAt:v.ambientCapturedAt,deviceId:v.deviceId,sampleRate:v.sampleRate,calibration:{...metricFields(c,["gainDb","peak","typical","adjusted","requiredActivePeak"]),status:c.status},result:{...metricFields(r,["peak","typical"]),levels:levels(r.levels,40),clipped:r.clipped,verdict:r.verdict}});
}
function metadata(m){
 ensure(object(m)&&typeof m.id==="string"&&idPattern.test(m.id)&&typeof m.title==="string"&&m.title.trim()===m.title&&["completed","interrupted"].includes(m.status)&&m.schemaVersion===1&&m.channels===1&&m.bitDepth===16&&m.encoding==="pcm-s16le"&&integer(m.frames,0,Number.MAX_SAFE_INTEGER/2)&&m.bytes===m.frames*2&&integer(m.chunkCount,0,m.frames)&&((m.frames===0)===(m.chunkCount===0))&&typeof m.approved==="boolean"&&(!m.approved||m.frames>0)&&Number.isFinite(m.updatedAt)&&Number.isFinite(m.createdAt)&&Number.isFinite(m.gainDb)&&(m.microphoneId===null||m.microphoneId===undefined||device(m.microphoneId)));
 ensure(m.transcription===undefined||(typeof m.transcription==="string"&&m.transcription.length<=MAX_TRANSCRIPTION_LENGTH),"Invalid recording transcription.");
 const phase=["pending","failed","complete","manual"].includes(m.transcriptionState)?m.transcriptionState:undefined;
 return {...recordingManifest({id:m.id,title:m.title,sampleRate:m.sampleRate,gainDb:m.gainDb,microphoneId:m.microphoneId,now:m.createdAt}),transcription:m.transcription??"",categories:normalizeCategories(m.categories??[]),...(phase?{transcriptionState:m.transcription&&phase!=="complete"?"manual":phase}:{}),status:m.status,updatedAt:m.updatedAt,approved:m.approved,frames:m.frames,bytes:m.bytes,chunkCount:m.chunkCount};
}
async function wavData(blob,m,frames){
 ensure(blob instanceof Blob&&integer(frames,1,WAV_MAX_DATA/2)&&blob.size===44+frames*2,"Invalid WAV length.");
 const expected=new Uint8Array(wavHeader(m.sampleRate,frames*2)),actual=new Uint8Array(await blob.slice(0,44).arrayBuffer());
 ensure(expected.every((v,i)=>v===actual[i]),"Unexpected WAV format.");return blob.slice(44);
}
export async function inspectBackup(files,{signal,onProgress=()=>{}}={}){
 ensure(files.length>0&&files.length<=10000,"Select all ZIP parts from one backup.");
 let identity=null,calibration=null,appearance=null,sharedSignature=null;const volumes=new Set(),records=new Map();let totalParts=0;
 for(const file of files){
  check(signal);onProgress(file.name||"ZIP");const entries=await readStudioZip(file,{signal}),manifest=await readJSON(entries.get("manifest.json"));
  ensure(object(manifest)&&manifest.format==="alsvoice-backup"&&manifest.version===1&&backupIdPattern.test(manifest.backupId)&&typeof manifest.createdAt==="string"&&Number.isFinite(Date.parse(manifest.createdAt))&&integer(manifest.volumes,1,10000)&&integer(manifest.volume,1,manifest.volumes)&&integer(manifest.recordingCount,0,10000)&&Array.isArray(manifest.files)&&manifest.files.length<=ZIP_MAX_ENTRIES&&Array.isArray(manifest.parts)&&manifest.parts.length<=10000,"Unsupported Studio backup.");
  const key=JSON.stringify([manifest.backupId,manifest.createdAt,manifest.volumes,manifest.recordingCount]);
  if(!identity)identity={key,id:manifest.backupId,createdAt:manifest.createdAt,volumes:manifest.volumes,count:manifest.recordingCount};
  ensure(key===identity.key&&!volumes.has(manifest.volume),"Select exactly one copy of every part from the same backup.");volumes.add(manifest.volume);
  const hashes=new Map();
  for(const f of manifest.files){
   check(signal);ensure(object(f)&&typeof f.path==="string","Invalid backup file metadata.");const entry=entries.get(f.path);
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
    const a=await readJSON(entries.get("calibration/ambient.json"));ensure(object(a),"Invalid ambient calibration.");const path=a.audioPath;
    ensure(typeof path==="string"&&/^calibration\/ambient\.[a-z0-9]+$/.test(path),"Invalid ambient audio path.");
    const audio=entries.get(path);ensure(audio&&audio.size>0&&audio.size<=16*1024*1024,"Missing ambient audio.");
    calibration.ambient=ambientHistory(a,audio);claimed.add(path);claimed.add("calibration/ambient.json");
   }
   if(entries.has("calibration/voice.json")){const v=await readJSON(entries.get("calibration/voice.json"));calibration.voice=voiceHistory(v);claimed.add("calibration/voice.json");}
   ensure(shared.every(([path])=>claimed.has(path))&&entries.has("README.txt"),"Unknown backup content.");
  }else ensure(sig===sharedSignature,"Calibration or settings differ between backup parts.");
  const claimedAudio=new Set();
  for(const part of manifest.parts){
   if(++totalParts>10000)throw Error("Too many recording entries in backup.");
   ensure(object(part),"Invalid recording part.");const m=metadata(part.recording);let item=records.get(m.id);
   if(!item){ensure(records.size<identity.count,"Unexpected recording count.");item={m,parts:[],count:part.parts};records.set(m.id,item);}
   ensure(JSON.stringify(item.m)===JSON.stringify(m)&&item.count===part.parts,"Inconsistent recording metadata.");
   if(!m.frames){ensure(part.part===0&&part.parts===0&&part.audioPath===null&&!item.parts.length);item.parts.push({part:0,frames:0});continue;}
   ensure(integer(part.parts,1,10000)&&integer(part.part,1,part.parts)&&integer(part.startChunk,0,m.chunkCount-1)&&integer(part.endChunk,part.startChunk+1,m.chunkCount)&&typeof part.audioPath==="string"&&new RegExp("^recordings/"+m.id+"/[^/]+\\.wav$").test(part.audioPath)&&!claimedAudio.has(part.audioPath));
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

