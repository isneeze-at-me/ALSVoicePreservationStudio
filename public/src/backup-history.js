import {sha256} from "./zip-store.js";
const validId=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==="object")return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
 return value;
}
export function readAppearance(storage=globalThis.localStorage){
 let v;try{v=JSON.parse(storage?.getItem("alsvoice-appearance-v1")||"null");}catch{}
 return {size:["standard","large","extra"].includes(v?.size)?v.size:"standard",contrast:["standard","high"].includes(v?.contrast)?v.contrast:"standard"};
}
/** Audio chunks in finalized recordings are immutable. Hash metadata and the
 * small ambient payload, not all PCM on every UI refresh. */
export async function backupFingerprint(records,tests,appearance){
 const {ambient,voice}=tests||{};let ambientData=null;
 if(ambient){const {audio,...metadata}=ambient;ambientData={metadata,audioType:audio?.type,bytes:audio?.size,hash:audio instanceof Blob?await sha256(audio):null};}
 const snapshot={records:[...records].sort((a,b)=>a.id.localeCompare(b.id)),ambient:ambientData,voice:voice||null,appearance};
 return sha256(new Blob([JSON.stringify(canonical(snapshot))]));
}
export async function currentBackupState(db,appearance=readAppearance()){
 const records=await db.list(),tests=await db.getCalibrationTests();
 if(records.some(r=>r.status==="recording"))return {kind:"active"};
 return {kind:"ready",fingerprint:await backupFingerprint(records,tests,appearance),hasData:records.length>0||Boolean(tests.ambient||tests.voice)};
}
const summarize=(attempt,at)=>({backupId:attempt.backupId,fingerprint:attempt.fingerprint,volumes:attempt.volumes,recordingCount:attempt.recordingCount,at});
export function applyBackupProgress(history,update,now=Date.now()){
 const {backupId,fingerprint,volumes,recordingCount,createdAt,part,result}=update;
 if(!validId.test(backupId)||!/^[a-f0-9]{64}$/.test(fingerprint)||!Number.isInteger(volumes)||volumes<1||volumes>10000||!Number.isInteger(recordingCount)||recordingCount<0||recordingCount>10000||!Number.isFinite(Date.parse(createdAt))||!["prepared","requested","verified"].includes(result)||(result!=="prepared"&&(!Number.isInteger(part)||part<0||part>=volumes)))throw Error("Invalid backup history update.");
 const attempts=[...(history?.attempts||[])],previous=attempts.find(a=>a.backupId===backupId);
 if(previous&&(previous.fingerprint!==fingerprint||previous.volumes!==volumes||previous.recordingCount!==recordingCount))throw Error("Backup history does not match this backup.");
 const attempt=previous?{...previous,parts:{...previous.parts}}:{backupId,fingerprint,volumes,recordingCount,createdAt,parts:{}};
 attempt.updatedAt=now;
 if(result!=="prepared"&&attempt.parts[part]!=="verified")attempt.parts[part]=result;
 const verified=Object.values(attempt.parts).filter(v=>v==="verified").length,requested=Object.keys(attempt.parts).length;
 let lastVerified=history?.lastVerified||null,lastRequested=history?.lastRequested||null;
 if(result==="verified"&&verified===volumes)lastVerified=summarize(attempt,now);
 if(result!=="prepared"&&requested===volumes)lastRequested=summarize(attempt,now);
 return {id:"backup-history",attempts:[attempt,...attempts.filter(a=>a.backupId!==backupId)].slice(0,8),lastVerified,lastRequested};
}
export function describeBackupState(state,history){
 if(state.kind==="active")return "Finish or recover the current recording before backing up.";
 if(!state.hasData)return "No recordings or microphone tests to back up yet.";
 const date=at=>new Date(at).toLocaleString();
 if(history?.lastVerified?.fingerprint===state.fingerprint)return "Current data was saved and verified on "+date(history.lastVerified.at)+". Keep the ZIP files safe.";
 if(history?.lastRequested?.fingerprint===state.fingerprint)return "ZIP save requested on "+date(history.lastRequested.at)+". Check the files on your device; saving has not been fully verified.";
 const latest=history?.attempts?.find(a=>a.fingerprint===state.fingerprint);
 if(latest){const count=Object.keys(latest.parts).length;if(count)return "Backup incomplete: "+count+" of "+latest.volumes+" parts saved or requested. Save every part.";}
 if(history?.lastVerified)return "Backup needed. Data has changed since the verified backup on "+date(history.lastVerified.at)+".";
 return "Backup needed. No verified ZIP backup is recorded in this browser.";
}
const statusVersion=new WeakMap();
export async function refreshBackupStatus(db,element){
 if(!db||!element)return;const v=(statusVersion.get(element)||0)+1;statusVersion.set(element,v);
 try{const [state,history]=await Promise.all([currentBackupState(db),db.getBackupHistory()]);if(statusVersion.get(element)===v)element.textContent=describeBackupState(state,history);}
 catch{if(statusVersion.get(element)===v)element.textContent="Backup status unavailable. Keep a ZIP copy on your device.";}
}
