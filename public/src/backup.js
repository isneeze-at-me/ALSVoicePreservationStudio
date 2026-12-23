import {backupFingerprint} from "./backup-history.js";
import {buildOriginalWav,planWavParts,validateWavManifest,wavFilename} from "./wav-export.js";
import {zipStore,sha256,ZIP_LIMIT,JSON_LIMIT} from "./zip-store.js?v=security-1";
const MiB=1024*1024, AUDIO_BUDGET=72*MiB, PARTS_PER_VOLUME=1000;
const json=value=>new Blob([JSON.stringify(value,null,2)+"\n"],{type:"application/json"});
const check=signal=>{if(signal?.aborted)throw Error("Backup cancelled.");};
const ambientExtension=type=>({"audio/wav":"wav","audio/x-wav":"wav","audio/webm":"webm","audio/ogg":"ogg","audio/mp4":"m4a","audio/mpeg":"mp3","video/webm":"webm","video/mp4":"mp4"}[type.toLowerCase().split(";")[0].trim()]||"bin");
export function appearanceSettings(value){return {size:["standard","large","extra"].includes(value?.size)?value.size:"standard",contrast:["standard","high"].includes(value?.contrast)?value.contrast:"standard"};}
async function assertIdle(db){if((await db.captureState())?.live)throw Error("Finish the active recording before making a backup.");}
function recordKey(m){return JSON.stringify(m);}
export async function planBackup(db,{signal,appearance,onProgress=()=>{}}={}){
 await assertIdle(db);const records=await db.list(),tests=await db.getCalibrationTests();
 if(records.some(m=>m.status==="recording"))throw Error("Recover unfinished recordings before making a backup.");
 if(records.length>10000)throw Error("Too many recordings for one backup set.");
 const calibration=[],{ambient,voice}=tests;
 if(ambient){
  if(!(ambient.audio instanceof Blob)||!ambient.audio.size||ambient.audio.size>16*MiB)throw Error("Ambient audio is invalid; no backup was created.");
  const {audio,...metadata}=ambient, path="calibration/ambient."+ambientExtension(audio.type);
  const meta=json({...metadata,audioPath:path,audioType:audio.type});if(meta.size>JSON_LIMIT)throw Error("Ambient metadata exceeds the restore limit.");
  calibration.push({path,blob:audio},{path:"calibration/ambient.json",blob:meta});
 }
 if(voice){const meta=json(voice);if(meta.size>JSON_LIMIT)throw Error("Voice metadata exceeds the restore limit.");calibration.push({path:"calibration/voice.json",blob:meta});}
 calibration.push({path:"settings.json",blob:json(appearanceSettings(appearance))});
 if(!records.length&&!ambient&&!voice)throw Error("There are no recordings or microphone tests to back up.");
 const volumes=[[]];let used=0,metadataUsed=16384,totalParts=0;
 // Reserve room for the full recording metadata (including transcription),
 // part paths, hashes, and pretty-printed manifest structure.
 function add(item,size){const metadataSize=json(item.m).size+2048;
  if(metadataSize+16384>JSON_LIMIT)throw Error("Recording metadata exceeds the restore limit.");
  if(used+size>AUDIO_BUDGET||metadataUsed+metadataSize>JSON_LIMIT||volumes.at(-1).length>=PARTS_PER_VOLUME){volumes.push([]);used=0;metadataUsed=16384;}
  volumes.at(-1).push(item);used+=size;metadataUsed+=metadataSize;if(++totalParts>10000)throw Error("Too many audio or recording entries for one backup set.");}
 for(const m of records){
  check(signal);
  if(!/^[a-f0-9]{32}$/.test(m.id)||!["completed","interrupted"].includes(m.status))throw Error("Unexpected recording metadata.");
  if(m.frames===0&&m.bytes===0&&m.chunkCount===0){add({m,range:null,index:0,count:0},0);continue;}
  validateWavManifest(m);
  const ranges=await planWavParts(db,m.id,{signal});
  for(let i=0;i<ranges.length;i++){
   const range=ranges[i],size=range.bytes+44;
   add({m,range,index:i+1,count:ranges.length},size);
  }
  onProgress(m.title);
 }
 const id=globalThis.crypto.randomUUID?globalThis.crypto.randomUUID():Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
 const createdAt=new Date().toISOString();
 const fingerprint=await backupFingerprint(records,tests,appearanceSettings(appearance));
 const plan={id,createdAt,records,volumes,calibration,fingerprint};
 await validateSnapshot(db,plan);
 return plan;
}
async function validateSnapshot(db,plan){
 await assertIdle(db);const current=await db.list(),map=new Map(current.map(m=>[m.id,recordKey(m)]));
 if(current.length!==plan.records.length||plan.records.some(m=>map.get(m.id)!==recordKey(m)))throw Error("Recordings changed. Prepare a new backup set.");
}
export function backupFilename(plan,index){return "ALSVoiceBackup_"+plan.createdAt.replace(/[:.]/g,"-")+"_"+plan.id.slice(0,8)+"_part-"+(index+1)+"-of-"+plan.volumes.length+".zip";}
export async function buildBackupVolume(db,plan,index,{signal,onProgress=()=>{}}={}){
 if(!Number.isInteger(index)||index<0||index>=plan.volumes.length)throw Error("Invalid backup part.");
 check(signal);await validateSnapshot(db,plan);
 const entries=[...plan.calibration],parts=[];
 for(const item of plan.volumes[index]){
  check(signal);const {m,range}=item;
  if(!range){parts.push({recording:m,audioPath:null,part:0,parts:0});continue;}
  onProgress(m.title);
  const wav=await buildOriginalWav(db,m.id,{...range,signal});
  if(wav.bytes!==range.bytes)throw Error("Original audio changed during backup.");
  const path="recordings/"+m.id+"/"+wavFilename(m.title,m.id,item.count>1?item.index:undefined).replace(/^ +| +$/g,"");
  entries.push({path,blob:wav.blob});
  parts.push({recording:m,audioPath:path,part:item.index,parts:item.count,startChunk:range.startChunk,endChunk:range.endChunk,frames:wav.frames});
 }
 entries.push({path:"README.txt",blob:new Blob(["ALS Voice Preservation Studio — local backup\n\nExtract this ZIP with your device's normal ZIP tool. Original recordings are standard PCM WAV files. If a recording or backup has multiple parts, retain every part in order. Calibration files are historical; voice-test audio was not stored by the Studio. This archive is not encrypted. Keep it private and store a second copy safely.\n"])});
 const files=[];
 for(const {path,blob} of entries){check(signal);files.push({path,bytes:blob.size,sha256:await sha256(blob)});}
 const manifest={format:"alsvoice-backup",version:1,backupId:plan.id,createdAt:plan.createdAt,volume:index+1,volumes:plan.volumes.length,recordingCount:plan.records.length,parts,files};
 const manifestBlob=json(manifest);if(manifestBlob.size>JSON_LIMIT)throw Error("Backup metadata exceeds the restore limit.");
 entries.push({path:"manifest.json",blob:manifestBlob});
 if(entries.reduce((sum,e)=>sum+e.blob.size,0)>ZIP_LIMIT)throw Error("Backup part exceeds the size limit.");
 const blob=await zipStore(entries,{signal});await validateSnapshot(db,plan);check(signal);return blob;
}

