/** Temporary browser-native recording. No upload, persistence or enhancement.
 * Keep chunks bounded, stop before releasing the input stream, and allow the
 * measurement test to succeed even when recording is unsupported. */
const MAX_BYTES=16*1024*1024;
export function capturePreview(stream,Recorder=globalThis.MediaRecorder){
 if(typeof Recorder!=="function")return null;
 let recorder;
 try{recorder=new Recorder(stream);}catch{return null;}
 let chunks=[],size=0,discarded=false,settled=false,resolve;
 const ready=new Promise(r=>{resolve=r;});
 const complete=blob=>{if(!settled){settled=true;resolve(blob);}};
 const discard=()=>{discarded=true;chunks=[];size=0;try{if(recorder.state!=="inactive")recorder.stop();}catch{}complete(null);};
 recorder.addEventListener("dataavailable",e=>{
  if(discarded||!e.data?.size)return;
  size+=e.data.size;if(size>MAX_BYTES){discard();return;}chunks.push(e.data);
 });
 recorder.addEventListener("error",discard);
 recorder.addEventListener("stop",()=>{
  const blob=!discarded&&chunks.length?new Blob(chunks,{type:recorder.mimeType||chunks[0].type}):null;
  chunks=[];size=0;complete(blob);
 });
 try{recorder.start(1000);}catch{discard();return null;}
 return {discard,finish(){try{if(recorder.state!=="inactive")recorder.stop();}catch{discard();}return ready;}};
}
