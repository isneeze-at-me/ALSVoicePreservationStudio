/** Compact processing-page capture. Identical calibration criteria and
 * spectrum to the setup guide; never changes the last sample on failure. */
import {ambientResult,AMBIENT_SECONDS,frameStats,dbfs} from "./audio-quality.js?v=ambient-green-39";
import {noisePower,buildProfile,FFT_SIZE} from "./noise-reduction.js?v=mic-repair-1";
import {capturePreview} from "./test-playback.js?v=mic-repair-1";
import {stopStream,permissionMessage} from "./microphone-selection.js?v=mic-repair-1";
export async function runInlineAmbientTest(record,{signal,onTick=()=>{},onCaptureEnd=()=>{},env=globalThis,capture=capturePreview}={}){
 const Audio=env.AudioContext||env.webkitAudioContext;
 if(!Audio||!env.navigator?.mediaDevices?.getUserMedia||!env.isSecureContext)throw Error("Microphone sound checks are unavailable in this browser.");
 let stream,context,source,analyser,preview,setupTimer,timer,limit,encoderTimer,stopped=false,cancelReject;
 const cancelled=new Promise((_,reject)=>{cancelReject=reject;});
 const cancel=message=>{if(!stopped){stopped=true;cancelReject(Error(message));}};
 const aborted=()=>cancel("Ambient test interrupted. Try again.");
 const ended=()=>cancel("Microphone disconnected. Try again.");
 signal?.addEventListener("abort",aborted,{once:true});
 const race=p=>Promise.race([p,cancelled]);
 const cleanupCapture=()=>{
  env.clearInterval(timer);env.clearTimeout(limit);env.clearTimeout(setupTimer);
  const track=stream?.getAudioTracks()[0];track?.removeEventListener("ended",ended);track?.removeEventListener("mute",ended);
  stopStream(stream);stream=null;
  try{source?.disconnect();analyser?.disconnect();}catch{}
  if(context&&context.state!=="closed")void context.close().catch(()=>{});
 };
 try{
  if(signal?.aborted){aborted();await cancelled;}
  setupTimer=env.setTimeout(()=>cancel("Microphone setup timed out. Try again."),30000);
  context=new Audio({sampleRate:record.sampleRate});
  const resumed=context.resume().catch(()=>{});
  const audio={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
  const mic=record.microphoneId;
  if(mic&&!["default","communications","alsvoice:system-input"].includes(mic))audio.deviceId={exact:mic};
  try{
   stream=await race(env.navigator.mediaDevices.getUserMedia({audio,video:false}).then(value=>{if(stopped)stopStream(value);return value;}));
  }catch(error){if(stopped)throw error;throw Error(permissionMessage(error));}
  const track=stream.getAudioTracks()[0],settings=track?.getSettings?.()||{};
  if(!track||track.readyState!=="live"||track.muted)throw Error("No live microphone input. Check your microphone and try again.");
  const deviceId=settings.deviceId;
  if(!deviceId||["default","communications"].includes(deviceId)||[settings.echoCancellation,settings.noiseSuppression,settings.autoGainControl].some(v=>v===true)||mic&&deviceId!==mic||context.sampleRate!==record.sampleRate)
   throw Error("The microphone or sample rate does not match this recording. Use the original microphone and try again.");
  track.addEventListener("ended",ended);track.addEventListener("mute",ended);
  await race(resumed);
  if(context.state!=="running")throw Error("Microphone audio is unavailable. Try again.");
  source=context.createMediaStreamSource(stream);analyser=context.createAnalyser();analyser.fftSize=FFT_SIZE;source.connect(analyser);
  const points=[],spectra=[],samples=new Float32Array(FFT_SIZE),duration=AMBIENT_SECONDS*1000,began=env.performance.now();
  preview=capture(stream);if(!preview)throw Error("Ambient audio could not be recorded in this browser.");
  env.clearTimeout(setupTimer);
  await race(new Promise(resolve=>{
   const tick=()=>{
    if(stopped)return;
    if(track.muted||track.readyState!=="live"||context.state!=="running"){cancel("Microphone became unavailable. Try again.");return;}
    const elapsed=env.performance.now()-began;
    if(elapsed>=duration){resolve();return;}
    analyser.getFloatTimeDomainData(samples);const frame=frameStats(samples),level=dbfs(frame.rms);
    if(points.length<AMBIENT_SECONDS*24+20){points.push({time:elapsed/1000,level});spectra.push({time:elapsed/1000,power:noisePower(samples)});}
    samples.fill(0);onTick({seconds:Math.ceil((duration-elapsed)/1000),level});
   };
   tick();timer=env.setInterval(tick,50);limit=env.setTimeout(resolve,duration);
  }));
  env.clearInterval(timer);env.clearTimeout(limit);onCaptureEnd();
  const result=ambientResult(points);
  if(!result||result.uncertain)throw Error("Not enough sound detected. Check that your microphone is connected and not muted, then repeat the test.");
  if(!result.pass)throw Error("Too noisy. Reduce background noise and repeat the ambient test.");
  const profile=buildProfile(spectra,result.start,result.end,context.sampleRate,deviceId);
  if(!profile)throw Error("Could not measure a usable ambient noise profile. Repeat the test.");
  const finished=preview.finish();cleanupCapture();
  const audioBlob=await race(Promise.race([finished,new Promise(resolve=>{encoderTimer=env.setTimeout(()=>resolve(null),5000);})]));
  if(!audioBlob?.size)throw Error("Ambient audio could not be saved. Repeat the test.");
  return {audio:audioBlob,profile,capturedAt:Date.now(),result:{...result,overridden:false},confirmedRecordingId:mic?undefined:record.id};
 }finally{
  stopped=true;signal?.removeEventListener("abort",aborted);env.clearTimeout(encoderTimer);preview?.discard();cleanupCapture();
 }
}
