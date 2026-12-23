/** Local device-copy history. Never infer an external save from browser storage
 * or a native save request. Verified chunk ranges may accumulate across saves. */
export function verifiedWavState(m,previous,startChunk,endChunk,now=Date.now(),deviceFile){
 if(!m||!["completed","interrupted"].includes(m.status)||!Number.isSafeInteger(m.chunkCount)||m.chunkCount<1||
 !Number.isSafeInteger(startChunk)||!Number.isSafeInteger(endChunk)||startChunk<0||endChunk<=startChunk||endChunk>m.chunkCount)throw Error("Invalid verified WAV range.");
 const old=previous?.chunkCount===m.chunkCount&&Array.isArray(previous.ranges)?previous.ranges:[];
 const ranges=[...old,[startChunk,endChunk]].filter(r=>Array.isArray(r)&&r.length===2&&Number.isSafeInteger(r[0])&&Number.isSafeInteger(r[1])&&r[0]>=0&&r[1]>r[0]&&r[1]<=m.chunkCount).sort((a,b)=>a[0]-b[0]);
 const merged=[];for(const r of ranges){const last=merged.at(-1);if(last&&r[0]<=last[1])last[1]=Math.max(last[1],r[1]);else merged.push([...r]);}
 const files=previous?.chunkCount===m.chunkCount&&Array.isArray(previous.files)?[...previous.files]:[];
 if(deviceFile?.filename&&(deviceFile.folder||deviceFile.handle)){const i=files.findIndex(f=>f.filename===deviceFile.filename&&f.startChunk===startChunk&&f.endChunk===endChunk);if(i>=0)files.splice(i,1);files.push({...deviceFile,startChunk,endChunk});}
 return {id:"device-copy-"+m.id,chunkCount:m.chunkCount,ranges:merged,verifiedAt:now,...(files.length?{files}:{}),...(previous?.filename?{filename:previous.filename}:{})};
}
export function recordingStatus(m,copy=m?.deviceCopy){
 const saved=Boolean(m?.chunkCount>0&&copy?.chunkCount===m.chunkCount&&Array.isArray(copy.ranges)&&copy.ranges.length===1&&Array.isArray(copy.ranges[0])&&copy.ranges[0][0]===0&&copy.ranges[0][1]===m.chunkCount);
 const processed=copy?.processing?.state==="ready"&&copy.processing.bitrate===192&&copy.processing.bytes>0;
 return {saved,processed:Boolean(processed)};
}
export function renderStatusRow(row,m,copy=m?.deviceCopy){
 const {saved,processed}=recordingStatus(m,copy);
 row.replaceChildren();
 for(const [yes,no,active,meaning] of [
  ["Saved","Not saved",saved,saved?"Complete WAV copy previously verified on this device":"No complete verified WAV copy recorded"],
  ["Processed","Not processed",processed,processed?"Current 192 kbps MP3 stored in this browser":"No saved processed audio"]
 ]){
  const pill=row.ownerDocument.createElement("span");
  pill.className="recording-status-pill";pill.dataset.complete=String(active);pill.textContent=active?yes:no;pill.title=meaning;pill.setAttribute("aria-label",pill.textContent+": "+meaning);row.append(pill);
 }
}

export function isVerifiedRange(copy,start,end){return Boolean(Array.isArray(copy?.ranges)&&copy.ranges.some(r=>Array.isArray(r)&&r[0]<=start&&r[1]>=end));}

export const saveFingerprint=(m,processing)=>JSON.stringify([m.id,m.title,m.transcription||"",m.transcriptionState||"",m.categories||[],m.updatedAt,processing?.token||null]);
export function isSaveCurrent(m,copy=m?.deviceCopy){const s=recordingStatus(m,copy);return s.saved&&s.processed&&copy.fullSave===saveFingerprint(m,copy.processing);}
