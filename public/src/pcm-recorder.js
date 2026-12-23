import {testsReady} from "./calibration-tests.js?v=storage-validation-1";
/** Foreground PCM recording controller. Call start directly from a user gesture.
 * Storage connection is caller-owned. No UI, network, post-processing or export.
 * Callbacks report committed frames, not merely captured audio.
 */
import {openRecordingStore,storageEstimate} from "./recording-storage.js?v=recovery-3";
import {storageRisk} from "./storage-protection.js?v=1";
import {loadGain} from "./voice-gain.js?v=storage-validation-1";
import {stopStream,SYSTEM_MIC} from "./microphone-selection.js";
import {pcmMetrics} from "./pcm-format.js";
const waitLimit=10000;
const failure=message=>new Error(message);
export function createPCMRecorder({environment=globalThis,store=null,requireAmbient=false,onState=()=>{},onProgress=()=>{},onLevel=()=>{},onStorageRisk=()=>{}}={}){
 let state="idle",session=null,context=null,stream=null,node=null,source=null,silent=null,db=store,ownsDB=false;
 let chain=Promise.resolve(),timer=null,setupTimer=null,commands=new Map(),token=0,version=0,disposed=false;
 let listeners=[],committed=null,queued=0,failed=false;
 let checkingCapacity=false,lastRisk=null,writeFailed=false;
 // Estimates are advisory. Never discard captured audio solely on an estimate.
 async function checkCapacity(){
  if(checkingCapacity||failed)return;checkingCapacity=true;
  try{const risk=storageRisk((await storageEstimate(environment.navigator?.storage)).available,committed?.sampleRate);if(!failed&&["recording","paused"].includes(state)&&risk!==lastRisk){lastRisk=risk;try{onStorageRisk(risk);}catch{}}}finally{checkingCapacity=false;}
 }
 const emit=(next,detail="")=>{state=next;try{onState({state,detail,manifest:committed});}catch{}};
 const listen=(target,event,fn)=>{target.addEventListener(event,fn);listeners.push(()=>target.removeEventListener(event,fn));};
 function release(){
  clearInterval(timer);clearTimeout(setupTimer);timer=setupTimer=null;
  for(const off of listeners.splice(0))try{off();}catch{}
  for(const item of commands.values()){clearTimeout(item.timer);item.reject(failure("Audio capture stopped."));}commands.clear();
  if(node){node.port.onmessage=null;try{node.port.close();}catch{}}
  for(const part of [source,node,silent])try{part?.disconnect();}catch{}
  stopStream(stream);stream=null;
  const old=context;context=null;node=source=silent=null;
  if(old&&old.state!=="closed")void old.close().catch(()=>{});
 }
 function closeOwned(){if(ownsDB&&db){db.close();db=null;ownsDB=false;}}
 function interrupt(message){
  if(["idle","completed","interrupted","failed"].includes(state))return;
  failed=true;version++;release();emit(session?"interrupted":"failed",message);
  // Preserve committed chunks; never finalize an interrupted capture as complete.
  // The transactional lease expires and explicit recovery marks the manifest.
  // Drain already received sequential chunks if the store remains open.
  void chain.catch(()=>{}).finally(closeOwned);
 }
 function command(type){
  if(!node)return Promise.reject(failure("Audio capture unavailable."));
  return new Promise((resolve,reject)=>{
   const id=++token;
   const timeout=setTimeout(()=>{commands.delete(id);reject(failure("Audio capture did not respond."));},waitLimit);
   commands.set(id,{resolve,reject,timer:timeout,type});
   try{node.port.postMessage({type,token:id});}catch(e){clearTimeout(timeout);commands.delete(id);reject(e);}
  });
 }
 function received(event){
  const m=event.data;
  if(!m||failed)return;
  if(m.type==="error"){interrupt(m.message||"Audio capture failed.");return;}
  if(m.type==="state"){
   const c=commands.get(m.token);
   if(c&&c.type===m.command){clearTimeout(c.timer);commands.delete(m.token);c.resolve(m);}
   return;
  }
  if(m.type==="level"){if(state==="recording"&&Number.isFinite(m.peak)&&m.peak>=0&&m.peak<=1){try{onLevel(m.peak);}catch{}}return;}
  if(m.type!=="chunk")return;
  if(++queued>4){interrupt("Storage could not keep up with recording.");return;}
  const current=session,port=node.port;
  chain=chain.then(async()=>{
   if(writeFailed)return;
   const stats=pcmMetrics(m.pcm);
   committed=await db.append(current.manifest.id,current.owner,m.sequence,m.pcm);
   if(!failed){try{onProgress({manifest:committed,...stats});}catch{}port.postMessage({type:"ack",sequence:m.sequence});}
  }).catch(e=>{writeFailed=true;interrupt(e?.name==="QuotaExceededError"?"Local storage is full. Saved audio can be recovered.":"Audio could not be saved. Previously committed audio is retained.");}).finally(()=>{queued--;});
 }
 async function start({title="Untitled recording",deviceId,beforeCapture}={}){
  if(disposed||state!=="idle")throw failure("Create a new recorder for each session.");
  const env=environment,Audio=env.AudioContext||env.webkitAudioContext;
  if(!env.isSecureContext||!Audio||!env.AudioWorkletNode||!env.navigator?.mediaDevices?.getUserMedia)throw failure("PCM recording is not supported by this browser.");
  const attempt=++version;emit("starting");failed=false;
  const current=()=>attempt===version&&!disposed;
  setupTimer=setTimeout(()=>interrupt("Microphone or storage setup timed out."),30000);
  try{
   // Fence the pending permission request too, not only an acquired stream.
   if(env.document?.visibilityState==="hidden")throw failure("Keep the recording page visible.");
   if(env.document)listen(env.document,"visibilitychange",()=>{if(env.document.visibilityState==="hidden")interrupt("Recording interrupted when the page was hidden.");});
   if(env.addEventListener)listen(env,"pagehide",()=>interrupt("Recording interrupted by navigation."));
   // Start resume and permission request before awaiting storage or modules:
   // iOS Safari needs the original user gesture for audio activation.
   context=new Audio();
   const resumed=context.resume();void resumed.catch(()=>{});
   let id=deviceId;if(id===undefined)try{id=env.sessionStorage.getItem("alsvoice-selected-mic-v1");}catch{}
   const audio={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
   if(id&&id!==SYSTEM_MIC)audio.deviceId={exact:id};
   const acquired=await env.navigator.mediaDevices.getUserMedia({audio,video:false});
   if(!current()||env.document?.visibilityState==="hidden"){stopStream(acquired);throw failure("Recording setup cancelled.");}
   stream=acquired;
   const track=stream.getAudioTracks()[0];
   if(!track||track.muted||track.readyState!=="live")throw failure("Microphone unavailable.");
   listen(track,"ended",()=>interrupt("Microphone disconnected."));
   listen(track,"mute",()=>interrupt("Microphone became unavailable."));
   await resumed;if(!current())throw failure("Recording setup cancelled.");
   if(context.state!=="running")throw failure("Audio context could not start.");
   listen(context,"statechange",()=>{if(context&&context.state!=="running")interrupt("Audio system interrupted.");});
   if(!context.audioWorklet)throw failure("AudioWorklet is unavailable.");
   await context.audioWorklet.addModule(new URL("./pcm-capture-worklet.js?v=live-meter-1",import.meta.url).href);
   if(!current())throw failure("Recording setup cancelled.");
   if(!db){const opened=await openRecordingStore({indexedDB:env.indexedDB,crypto:env.crypto,onVersionChange:()=>interrupt("Recording database changed.")});if(!current()){opened.close();throw failure("Recording setup cancelled.");}db=opened;ownsDB=true;}
   await db.probe();if(!current())throw failure("Recording setup cancelled.");
   const settings=track.getSettings?.()||{};
   const rate=context.sampleRate;
   const known=typeof settings.deviceId==="string"&&settings.deviceId&&!["default","communications"].includes(settings.deviceId)&&![settings.echoCancellation,settings.noiseSuppression,settings.autoGainControl].some(v=>v===true)?settings.deviceId:null;
   let gainDb=0;
   if(requireAmbient){const tests=await db.getCalibrationTests();if(!current())throw failure("Recording setup cancelled.");if(!testsReady(tests,known,rate)){throw Object.assign(failure("Complete both microphone tests in Getting Started."),{code:"ambient-required"});}gainDb=tests.voice.calibration.gainDb;}else try{gainDb=loadGain(env.sessionStorage,known,rate);}catch{}
   // No gain applied to original PCM. Store calibration for separate derivative.
   if(beforeCapture){await beforeCapture;if(!current())throw failure("Recording setup cancelled.");}
   const created=await db.begin({title,sampleRate:rate,gainDb,microphoneId:known});
   session=created;committed=created.manifest;
   if(!current())throw failure("Recording setup cancelled; empty or committed draft recoverable.");
   source=context.createMediaStreamSource(stream);
   node=new env.AudioWorkletNode(context,"studio-pcm-v1",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:"explicit",channelInterpretation:"discrete"});
   node.port.onmessage=received;listen(node,"processorerror",()=>interrupt("Audio processing stopped unexpectedly."));
   silent=context.createGain();silent.gain.value=0;
   source.connect(node);node.connect(silent);silent.connect(context.destination);
   await command("start");if(!current())throw failure("Recording setup cancelled.");
   clearTimeout(setupTimer);setupTimer=null;
   timer=setInterval(()=>{if(failed)return;void db.heartbeat(session.manifest.id,session.owner).catch(()=>interrupt("Recording storage ownership expired."));void checkCapacity();},5000);
   emit("recording");void checkCapacity();return committed;
  }catch(e){
   if(current())interrupt(e?.message||"Recording setup failed.");
   closeOwned();throw e;
  }
 }
 async function transition(from,type,to){
  if(state!==from)throw failure("Recording is not ready for that action.");
  emit(type==="pause"?"pausing":"resuming");
  try{await command(type);await chain;if(failed)throw failure("Recording interrupted.");emit(to);return committed;}
  catch(e){interrupt(e.message);throw e;}
 }
 async function stop(){
  if(!["recording","paused"].includes(state))throw failure("Recording is not ready to stop.");
  emit("stopping");
  try{
   await command("stop");await chain;if(failed)throw failure("Recording interrupted.");
   clearInterval(timer);timer=null;
   const result=await db.finish(session.manifest.id,session.owner);
   committed=result;if(failed)throw failure("Recording interrupted during final save.");
   release();closeOwned();emit("completed");return result;
  }catch(e){interrupt(e.message);throw e;}
 }
 return {start,pause:()=>transition("recording","pause","paused"),resume:()=>transition("paused","resume","recording"),stop,
  dispose(){disposed=true;interrupt("Recording closed.");},get state(){return state;},get manifest(){return committed;}};
}

