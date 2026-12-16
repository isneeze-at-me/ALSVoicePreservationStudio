import { audioInputs, activeInput, stopStream, permissionMessage, visibleInputs, SYSTEM_MIC } from "./microphone-selection.js";

// Only acquire access during this guide step; never consume audio samples.
// A system-managed input remains usable even when mobile browsers hide device IDs.
const media = navigator.mediaDevices;
const status = document.querySelector("#mic-status");
const list = document.querySelector("#mic-list");
const refresh = document.querySelector("#mic-refresh");
const allow = document.querySelector("#mic-allow");
const next = document.querySelector("#mic-next");
const selectionKey = "alsvoice-selected-mic-v1";
let stream = null, selected = null, devices = [], generation = 0, busy = false, leaving = false;
let permission = null, pendingRefresh = false;
const trackNow = () => stream?.getAudioTracks()[0];
function ready() {
  const track = trackNow();
  return Boolean(selected && track?.readyState === "live" && !track.muted && document.visibilityState !== "hidden" && permission?.state !== "denied");
}
function invalidate() {
  next.disabled = true;
  selected = null;
  const old = stream; stream = null; stopStream(old);
  try { sessionStorage.removeItem(selectionKey); } catch { /* Private browsing may block storage. */ }
}
function render() {
  const focusedId = document.activeElement?.dataset?.deviceId;
  list.replaceChildren(...devices.map((device,index) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "mic-device";
    button.dataset.deviceId = device.deviceId; button.disabled = busy;
    const chosen = selected === device.deviceId && ready();
    button.setAttribute("aria-pressed",String(chosen));
    // Separate the device name from the selection badge so long names wrap cleanly.
    const name = document.createElement("span");
    name.className = "mic-name";
    name.textContent = device.label || "Microphone " + (index+1);
    button.append(name);
    if (chosen) {
      const tag = document.createElement("span");
      tag.className = "mic-selected"; tag.textContent = "✓ Selected"; button.append(tag);
    }
    button.addEventListener("click",()=>openMicrophone(device.deviceId));
    return button;
  }));
  next.disabled = busy || !ready();
  allow.hidden = ready();
  allow.disabled = busy;
  refresh.disabled = busy;
  if (focusedId) Array.from(list.children).find(b=>b.dataset.deviceId===focusedId && !b.disabled)?.focus();
}
async function enumerate() {
  // Enumeration may be blocked, incomplete, or absent despite working capture.
  try { return await media.enumerateDevices?.() || []; } catch { return []; }
}
function syncTrack(track) {
  if (trackNow() !== track) return;
  if (track.readyState !== "live") {
    invalidate(); status.textContent = "Microphone disconnected. Choose a microphone or try again.";
  } else status.textContent = ready() ? "Microphone ready." : "Microphone temporarily unavailable. Try again if needed.";
  render();
}
async function openMicrophone(id = null) {
  if (busy || leaving) return;
  const token = ++generation;
  busy = true; invalidate(); status.textContent = "Allow microphone access if your browser asks.";
  render();
  let candidate;
  try {
    // Do not await anything before getUserMedia: mobile browsers may require a user gesture.
    const exact = id && id !== SYSTEM_MIC;
    candidate = await media.getUserMedia({audio:exact ? {deviceId:{exact:id}} : true,video:false});
    if (leaving || token !== generation) return;
    const track = candidate.getAudioTracks()[0];
    if (!track || track.readyState !== "live") throw new Error("No live track");
    const found = await enumerate();
    if (leaving || token !== generation) return;
    const settings = track.getSettings?.() || {};
    const match = activeInput(found,settings,track.label);
    if (exact && settings.deviceId && settings.deviceId !== id && id !== "default" && id !== "communications") {
      throw Object.assign(new Error("Different microphone opened"),{name:"OverconstrainedError"});
    }
    devices = visibleInputs(found,track);
    // Successful exact access is authoritative when enumeration is incomplete.
    selected = exact ? id : match?.deviceId || SYSTEM_MIC;
    if (!devices.some(d=>d.deviceId===selected)) devices.unshift({kind:"audioinput",deviceId:selected,label:track.label || "Selected microphone"});
    stream = candidate; candidate = null;
    for (const event of ["ended","mute","unmute"]) track.addEventListener(event,()=>syncTrack(track));
    status.textContent = ready() ? "Microphone ready." : "Microphone temporarily unavailable.";
  } catch(error) {
    if (leaving || token !== generation) return;
    status.textContent = permissionMessage(error);
    devices = audioInputs(await enumerate());
  } finally {
    stopStream(candidate);
    if (!leaving && token===generation) {
      busy=false; render();
      if (pendingRefresh) { pendingRefresh=false; void refreshList(); }
    }
  }
}
async function refreshList() {
  if (leaving) return;
  if (busy) { pendingRefresh=true; return; }
  const token = generation;
  const found = await enumerate();
  if (leaving || busy || token!==generation) return;
  const track=trackNow();
  // For explicit inputs, disappearance from a nonempty list is meaningful.
  // Empty lists on restricted browsers are not proof of removal.
  if (selected && selected!==SYSTEM_MIC && found.some(d=>d.kind==="audioinput" && d.deviceId) &&
      !audioInputs(found).some(d=>d.deviceId===selected)) {
    invalidate(); status.textContent="Microphone list changed. Choose your microphone again.";
  }
  devices=visibleInputs(found,trackNow());
  if (ready() && !devices.some(d=>d.deviceId===selected)) devices.unshift({kind:"audioinput",deviceId:selected,label:track?.label || "Current microphone"});
  render();
}
function release() {
  leaving=true; generation++; stopStream(stream); stream=null; next.disabled=true;
}
next.addEventListener("click",()=>{
  if (!ready() || busy) return;
  // Default routing stores no device ID. Later capture must request access again.
  try { if(selected===SYSTEM_MIC) sessionStorage.removeItem(selectionKey); else sessionStorage.setItem(selectionKey,selected); } catch {}
  release(); location.href="guide-step-2.html";
});
allow.addEventListener("click",()=>openMicrophone(selected));
refresh.addEventListener("click",()=>ready() ? refreshList() : openMicrophone());
window.addEventListener("pagehide",release);
window.addEventListener("pageshow",event=>{
  if(event.persisted && media?.getUserMedia) { leaving=false; busy=false; openMicrophone(); }
});
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="hidden") { if(busy) { generation++; busy=false; } invalidate(); status.textContent="Microphone access paused. Allow access again when ready."; render(); }
  else if(!leaving) { render(); void refreshList(); }
});
if (!media?.getUserMedia || !window.isSecureContext) {
  status.textContent="Open this page in a supported browser over HTTPS (or localhost) to use your microphone.";
  allow.disabled=true; refresh.disabled=true;
} else {
  media.addEventListener?.("devicechange",()=>void refreshList());
  // Permissions API is optional and not uniformly implemented (especially Safari).
  // Its result never replaces an actual successful getUserMedia call.
  try {
    navigator.permissions?.query({name:"microphone"}).then(result=>{
      permission=result;
      result.addEventListener("change",()=>{
        if(result.state==="denied") { invalidate(); status.textContent="Microphone permission was removed. Allow access and try again."; }
        render();
      });
      if(result.state==="denied" && !busy) { invalidate(); render(); }
    }).catch(()=>{});
  } catch {}
  // Entering the step requests permission. A dedicated button supports browsers
  // requiring a gesture and lets users retry after denial or OS interruption.
  openMicrophone();
}
