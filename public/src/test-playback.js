/** Temporary browser-native recording. No persistent storage or upload.
 * Discard drops chunks, detaches listeners, stops encoder and settles pending
 * finish with null. No stored promise retains a completed audio Blob. */
const MAX_BYTES=16*1024*1024;
export function capturePreview(stream,Recorder=globalThis.MediaRecorder){
 if(typeof Recorder!=="function")return null;
 let recorder;
 try{recorder=new Recorder(stream);}catch{return null;}
 let chunks=[],size=0,discarded=false,finished=false,resolve=null;
 function detach(){
  if(!recorder)return;
  recorder.removeEventListener("dataavailable",onData);
  recorder.removeEventListener("error",discard);
  recorder.removeEventListener("stop",onStop);
 }
 function settle(blob){
  const callback=resolve;resolve=null;finished=true;
  chunks=[];size=0;detach();recorder=null;
  if(callback)callback(blob);
 }
 function discard(){
  discarded=true;chunks=[];size=0;
  const instance=recorder;
  detach();
  try{if(instance&&instance.state!=="inactive")instance.stop();}catch{}
  settle(null);
 }
 function onData(e){
  if(discarded||finished||!e.data?.size)return;
  size+=e.data.size;if(size>MAX_BYTES){discard();return;}chunks.push(e.data);
 }
 function onStop(){
  // Only produce audio when the controller explicitly requests completion.
  const blob=!discarded&&resolve&&chunks.length?new Blob(chunks,{type:recorder.mimeType||chunks[0].type}):null;
  settle(blob);
 }
 recorder.addEventListener("dataavailable",onData);
 recorder.addEventListener("error",discard);
 recorder.addEventListener("stop",onStop);
 try{recorder.start(1000);}catch{discard();return null;}
 return {discard,finish(){
  if(discarded||finished||!recorder||resolve)return Promise.resolve(null);
  return new Promise(r=>{
   resolve=r;
   try{if(recorder.state!=="inactive")recorder.stop();else discard();}catch{discard();}
  });
 }};
}
