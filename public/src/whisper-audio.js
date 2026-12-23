// Bounded overlapping windows; never assemble an unbounded WAV/AudioBuffer.
export async function* pcmWindows(store,record,{signal,seconds=60,overlapSeconds=4}={}){
 const capacity=Math.max(1,Math.round(record.sampleRate*seconds));
 const overlap=Math.min(capacity-1,Math.max(0,Math.round(record.sampleRate*overlapSeconds)));
 let window=new Int16Array(capacity),used=0,seen=0;
 for(let i=0;i<record.chunkCount;i++){
  if(signal?.aborted)throw new DOMException("Transcription paused","AbortError");
  const chunk=await store.readChunk(record.id,i);
  if(!chunk||chunk.sequence!==i||chunk.recordingId!==record.id||!(chunk.pcm instanceof ArrayBuffer)||chunk.pcm.byteLength!==chunk.frames*2||chunk.frames<=0)throw Error("Original recording audio is incomplete.");
  const pcm=new Int16Array(chunk.pcm);let offset=0;seen+=pcm.length;
  if(seen>record.frames)throw Error("Original recording length is inconsistent.");
  while(offset<pcm.length){
   const count=Math.min(capacity-used,pcm.length-offset);window.set(pcm.subarray(offset,offset+count),used);used+=count;offset+=count;
   if(used===capacity){
    const previous=window;window=new Int16Array(capacity);window.set(previous.subarray(capacity-overlap));used=overlap;
    yield previous;
   }
  }
 }
 if(seen!==record.frames)throw Error("Original recording length is inconsistent.");
 if(used&&(seen<capacity||used>overlap))yield window.slice(0,used);
}
// Weighted averaging across sample intervals prevents a 48 kHz -> 16 kHz
// conversion from simply discarding two out of every three samples.
export function resample16k(pcm,rate){
 if(!(pcm instanceof Int16Array)||!Number.isInteger(rate)||rate<8000||rate>192000)throw Error("Unsupported audio format.");
 const count=Math.max(1,Math.round(pcm.length*16000/rate)),result=new Float32Array(count),step=rate/16000;
 for(let i=0;i<count;i++){
  const start=i*step,end=Math.min(pcm.length,(i+1)*step);
  let sum=0,weight=0;
  for(let j=Math.floor(start);j<Math.ceil(end);j++){
   const w=Math.max(0,Math.min(end,j+1)-Math.max(start,j));if(j>=pcm.length)break;sum+=pcm[j]*w;weight+=w;
  }
  result[i]=weight?sum/(32768*weight):0;
 }
 return result;
}
const normalize=word=>word.toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
// Whisper's internal 30-second strides handle each window. Match repeated
// boundary words across the short overlap between consecutive windows.
export function mergeTranscription(previous,next){
 const a=previous.trim(),b=next.trim();if(!a||!b)return a||b;
 const left=a.split(/\s+/),right=b.split(/\s+/);
 for(let n=Math.min(30,left.length,right.length);n>=2;n--){
  if(left.slice(-n).every((word,i)=>normalize(word)&&normalize(word)===normalize(right[i])))return [a,...right.slice(n)].join(" ");
 }
 return a+" "+b;
}
