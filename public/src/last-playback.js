import {buildOriginalWav,WAV_MAX_DATA} from "./wav-export.js";
import {playbackEnvelope,playbackPeak} from "./playback-meter.js?v=2";
/** Latest nonempty finalized recording, ordered by finalization time rather
 * than creation time. Interrupted recordings become eligible after recovery. */
export function latestSavedRecording(items){
 return items.filter(m=>["completed","interrupted"].includes(m.status)&&Number.isSafeInteger(m.frames)&&m.frames>0).sort((a,b)=>b.updatedAt-a.updatedAt||b.createdAt-a.createdAt||String(b.id).localeCompare(String(a.id)))[0]||null;
}
/** Prepare a bounded original WAV before enabling Playback. This preserves
 * a direct user-gesture audio.play() call for mobile Safari. No autoplay.
 * Oversize audio remains accessible in parts from My Recordings. */
export function createLastPlayback({audio,button,onError=()=>{},onState=()=>{},onProgress=()=>{},urls=globalThis.URL}){
 let url=null,generation=0,job=null,loaded=false,allowed=false,playing=false,envelope=null,timer=null,attempt=0,started=false;
 const tick=()=>{if(playing){const seconds=audio.currentTime;onProgress({seconds,peak:playbackPeak(envelope,seconds)});}};
 const update=()=>{button.textContent=playing?"Stop Playback":"Playback";button.setAttribute("aria-disabled",String(!allowed||!loaded));};
 const stop=()=>{const wasPlaying=playing;playing=false;started=false;attempt++;clearInterval(timer);timer=null;audio.pause();try{audio.currentTime=0;}catch{}update();if(wasPlaying)onState(false);};
 function clear(){generation++;job?.abort();job=null;loaded=false;stop();envelope=null;audio.removeAttribute("src");audio.load();if(url)urls.revokeObjectURL(url);url=null;update();}
 async function prepare(store){
  clear();const g=generation,controller=new AbortController();job=controller;
  try{
   const m=latestSavedRecording(await store.list());if(g!==generation||!m)return;
   if(m.bytes>WAV_MAX_DATA){onError("Latest recording is large. Play its WAV parts in My Recordings.");return;}
   const w=await buildOriginalWav(store,m.id,{signal:controller.signal});
   const levels=await playbackEnvelope(w,{signal:controller.signal});
   if(g!==generation)return;
   envelope=levels;url=urls.createObjectURL(w.blob);audio.src=url;loaded=true;update();
  }catch(e){if(g===generation)onError("Playback unavailable. "+(e.message||"Open My Recordings."));}
 }
 button.addEventListener("click",()=>{
  if(!allowed||!loaded)return;
  if(playing){stop();return;}
  const g=generation,a=++attempt;playing=true;started=false;update();onState(true);tick();timer=setInterval(tick,50);
  try{Promise.resolve(audio.play()).then(()=>{if(g===generation&&a===attempt&&playing){started=true;tick();}}).catch(()=>{if(g===generation&&a===attempt&&playing){stop();onError("Playback could not start. Try again or open My Recordings.");}});}
  catch{stop();onError("Playback could not start. Try again or open My Recordings.");}
 });
 audio.addEventListener("playing",()=>{if(playing){started=true;tick();}});
 audio.addEventListener("timeupdate",tick);
 audio.addEventListener("ended",stop);
 audio.addEventListener("pause",()=>{if(playing&&started&&audio.paused)stop();});
 audio.addEventListener("error",()=>{if(loaded){stop();onError("Playback failed. Open My Recordings.");}});
 return {prepare,clear,stop,setAllowed(value){allowed=Boolean(value);if(!allowed&&playing)stop();update();}};
}
