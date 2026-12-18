import {clearGain,clearAmbientGain} from "./voice-gain.js?v=storage-validation-1";
import {clearNoiseProfile} from "./noise-preference.js?v=post-only";
import { audioInputs, activeInput, stopStream, permissionMessage, visibleInputs, SYSTEM_MIC } from "./microphone-selection.js";

// Only acquire access during this guide step; never consume audio samples.
// A system-managed input remains usable even when mobile browsers hide device IDs.
const media = navigator.mediaDevices;
const status = document.querySelector("#mic-status");
const list = document.querySelector("#mic-list");
const refresh = document.querySelector("#mic-refresh");
const allow = document.querySelector("#mic-allow");
const next = document.querySelector("#mic-next");
const recovery = document.querySelector("#mic-recovery");
const recoverySteps = document.querySelector("#mic-recovery-steps");
let attempted = false;
let failed = false;
const selectionKey = "alsvoice-selected-mic-v1";
let stream = null, selected = null, devices = [], generation = 0, busy = false, leaving = false;
let permission = null, pendingRefresh = false;
let pendingStream = null;
let preferred = null;
try { preferred = sessionStorage.getItem(selectionKey); } catch {}
const trackNow = () => stream?.getAudioTracks()[0];
function ready() {
  const track = trackNow();
  return Boolean(selected && track?.readyState === "live" && !track.muted && document.visibilityState !== "hidden");
}
function invalidate() {
  next.disabled = true;
  selected = null;
  const old = stream; stream = null; stopStream(old);
  try { sessionStorage.removeItem(selectionKey); } catch { /* Private browsing may block storage. */ }
}
// Reuse device buttons so screen reader virtual cursors and keyboard focus survive refresh.
const deviceButtons = new Map();
function render() {
  // Keep success announcements accessible without repeating the selected microphone visually.
  status.classList.toggle("sr-only",ready() && !busy);
  const focused = document.activeElement;
  const available = new Set(devices.map(d=>d.deviceId));
  for (const [id, button] of deviceButtons) {
    if (!available.has(id)) { button.remove(); deviceButtons.delete(id); }
  }
  devices.forEach((device,index)=>{
    let button = deviceButtons.get(device.deviceId);
    if (!button) {
      button=document.createElement("button");
      button.type="button"; button.className="mic-device";
      // Device identifiers remain in the local Map, not DOM attributes.
      const name=document.createElement("span"); name.className="mic-name";
      const tag=document.createElement("span"); tag.className="mic-selected";
      tag.textContent="✓ Selected"; tag.setAttribute("aria-hidden","true");
      button.append(name,tag);
      button.addEventListener("click",()=>openMicrophone(device.deviceId));
      deviceButtons.set(device.deviceId,button);
    }
    const name=device.label || "Microphone "+(index+1);
    if(button.firstChild.textContent!==name) button.firstChild.textContent=name;
    const chosen=selected===device.deviceId && ready();
    button.setAttribute("aria-pressed",String(chosen));
    button.setAttribute("aria-disabled",String(busy));
    button.lastChild.hidden=!chosen;
    if(list.children[index]!==button) list.insertBefore(button,list.children[index] || null);
  });
  list.hidden=!devices.length;
  next.disabled=busy || !ready();
  allow.hidden=ready();
  allow.setAttribute("aria-disabled",String(busy));
  refresh.setAttribute("aria-disabled",String(busy));
  refresh.hidden=!ready();
  allow.textContent=busy ? "Checking microphone…" : attempted ? "Try Again" : "Enable Microphone";
  recovery.hidden=!failed || busy || ready();
  // A hidden or removed focused control must not strand keyboard users at the page start.
  if(document.visibilityState!=="hidden" && !leaving && !busy &&
    ((focused===allow && allow.hidden) || (focused===refresh && refresh.hidden) ||
     (focused===next && next.disabled) || (focused?.classList?.contains("mic-device") && !focused.isConnected))) {
    (ready() ? deviceButtons.get(selected) || next : allow).focus();
  }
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
async function openMicrophone(id = null, automatic = false) {
  if (busy || leaving) return;
  const origin = document.activeElement;
  const token = ++generation;
  attempted = true; failed = false;
  // Automatic access is permitted only when the browser confirms an existing grant.
  if (automatic && permission?.state !== "granted") return;
  const previous = preferred;
  busy = true; invalidate(); status.textContent = automatic || permission?.state === "granted" ? "Checking microphone connection…" : "Allow microphone access if your browser asks.";
  render();
  let candidate;
  try {
    // Do not await anything before getUserMedia: mobile browsers may require a user gesture.
    const exact = id && id !== SYSTEM_MIC;
    candidate = await media.getUserMedia({audio:exact ? {deviceId:{exact:id}} : true,video:false});
    if (leaving || token !== generation || document.visibilityState === "hidden") return;
    pendingStream = candidate;
    const track = candidate.getAudioTracks()[0];
    if (!track || track.readyState !== "live") throw new Error("No live track");
    const found = await enumerate();
    if (leaving || token !== generation || document.visibilityState === "hidden") return;
    const settings = track.getSettings?.() || {};
    const match = activeInput(found,settings,track.label);
    if (exact && settings.deviceId && settings.deviceId !== id && id !== "default" && id !== "communications") {
      throw Object.assign(new Error("Different microphone opened"),{name:"OverconstrainedError"});
    }
    devices = visibleInputs(found,track);
    // Successful exact access is authoritative when enumeration is incomplete.
    selected = exact ? id : match?.deviceId || SYSTEM_MIC;
    if (!devices.some(d=>d.deviceId===selected)) devices.unshift({kind:"audioinput",deviceId:selected,label:track.label || "Selected microphone"});
    if (previous !== selected) { try { clearNoiseProfile(sessionStorage);clearAmbientGain(sessionStorage);clearGain(sessionStorage); } catch {} }
    preferred = selected;
    stream = candidate; pendingStream = null; candidate = null;
    for (const event of ["ended","mute","unmute"]) track.addEventListener(event,()=>syncTrack(track));
    status.textContent = ready() ? (devices.find(d=>d.deviceId===selected)?.label || "Microphone") + " selected. Next is available." : "Microphone temporarily unavailable.";
  } catch(error) {
    if (leaving || token !== generation) return;
    failed = true;
    status.textContent = error?.name === "NotAllowedError" ? "We need permission to use your microphone." : permissionMessage(error);
    recoverySteps.replaceChildren(...recoveryInstructions(navigator).map(text => { const li = document.createElement("li"); li.textContent = text; return li; }));
    devices = []; // Do not enumerate hardware after failed permission.
  } finally {
    stopStream(candidate);
    if (pendingStream === candidate) pendingStream = null;
    if (!leaving && token===generation) {
      busy=false; render();
      // Move to recovery only for an explicit failed attempt, never on background refresh.
      if(!automatic && failed && document.visibilityState!=="hidden" && (document.activeElement===origin || document.activeElement===document.body || document.activeElement===allow)) document.querySelector("#mic-recovery-title").focus();
      if (pendingRefresh) { pendingRefresh=false; void refreshList(); }
    }
  }
}
async function refreshList() {
  if (leaving) return;
  if (busy) { pendingRefresh=true; return; }
  if(!attempted || !stream || document.visibilityState === "hidden") return;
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
  leaving=true; generation++; stopStream(pendingStream); pendingStream=null; stopStream(stream); stream=null; next.disabled=true;
}
next.addEventListener("click",()=>{
  if (!ready() || busy) return;
  // Default routing stores no device ID. Later capture must request access again.
  try { if(selected===SYSTEM_MIC) sessionStorage.removeItem(selectionKey); else sessionStorage.setItem(selectionKey,selected); } catch {}
  release(); location.href="guide-step-2.html";
});
allow.addEventListener("click",()=>openMicrophone(selected || preferred));
refresh.addEventListener("click",()=>{ if(!busy && ready()) void refreshList(); });
window.addEventListener("pagehide",release);
window.addEventListener("pageshow",event=>{
  if(event.persisted && media?.getUserMedia) { leaving=false; busy=false; invalidate(); status.textContent="Checking microphone permission…"; render(); void checkExistingPermission(); }
});
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="hidden") {
    // A permission prompt may temporarily hide the page before capture starts.
    // Once a stream exists, release it immediately, even during enumeration.
    if(pendingStream) { stopStream(pendingStream); pendingStream=null; generation++; busy=false; }
    if(!busy) { invalidate(); devices=[]; status.textContent="Microphone access paused. Enable it again when ready."; render(); }
  }
  else if(!leaving) { render(); if(ready()) void refreshList(); else if(!failed) void checkExistingPermission(); }
});
if (!media?.getUserMedia || !window.isSecureContext) {
  status.textContent="Open this page in a supported browser over HTTPS (or localhost) to use your microphone.";
  allow.disabled=true; refresh.disabled=true;
} else {
  media.addEventListener?.("devicechange",()=>void refreshList());
  render();
  void checkExistingPermission();
}

// Query without prompting. Unsupported browsers retain the explicit enable button.
async function checkExistingPermission(){
  if(leaving||busy||ready()||document.visibilityState==="hidden")return;
  const token=generation;
  status.textContent="Checking microphone permission…";
  try {
    const result=await navigator.permissions?.query({name:"microphone"});
    if(leaving||busy||token!==generation||document.visibilityState==="hidden")return;
    if(permission!==result){
      permission?.removeEventListener?.("change",permissionChanged);
      permission=result||null;
      permission?.addEventListener?.("change",permissionChanged);
    }
    if(permission?.state==="granted"){await openMicrophone(preferred,true);return;}
    status.textContent=permission?.state==="denied"?"Microphone access is blocked. Select Enable Microphone for help.":"Select Enable Microphone to get started.";
  } catch { if(!leaving&&!busy&&token===generation)status.textContent="Select Enable Microphone to get started."; }
  render();
}
function permissionChanged(){
  if(permission?.state==="granted"){void checkExistingPermission();return;}
  if(!busy&&stream){invalidate();status.textContent="Microphone permission was removed. Try again.";render();}
}

// Platform hints are used locally only to tailor recovery advice, never for tracking.
function recoveryInstructions(nav) {
  const ua = nav.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(nav.platform || "") && nav.maxTouchPoints > 1)) return [
    "Open the Settings app on your iPhone or iPad.",
    "Select Apps, then Safari. On older devices, select Safari directly in Settings.",
    "Scroll to Settings for Websites and select Microphone.",
    "Select Ask.",
    "Return to this website in Safari, select Try Again, and choose Allow when prompted."
  ];
  if (/Android/i.test(ua)) return [
    "Open your phone or tablet's Settings app.",
    "Select Apps, choose your browser (such as Chrome), then select Permissions.",
    "Select Microphone and choose Allow only while using the app, if available.",
    "If your device has a Microphone access privacy switch, make sure it is on.",
    "Return to your browser. In Chrome, open the menu → Settings → Site settings → Microphone. Allow this website if it is blocked. Other browsers have similar site permissions.",
    "Return here and select Try Again."
  ];
  if (/Windows|Win32|Win64/i.test(ua+" "+(nav.platform || ""))) return [
    "Open Start, then Settings.",
    "On Windows 11, select Privacy & security → Microphone. On Windows 10, select Privacy → Microphone.",
    "Turn on microphone access and allow apps to use your microphone.",
    "Also enable microphone access for desktop apps, including your browser.",
    "Return to your browser and check this website's microphone permission near the address bar. Allow access if it is blocked.",
    "Select Try Again."
  ];
  if (/Mac/i.test(ua+" "+(nav.platform || ""))) return [
    "Open the Apple menu and select System Settings.",
    "Select Privacy & Security → Microphone. On older Macs, use System Preferences → Security & Privacy → Privacy → Microphone.",
    "Allow the browser you are using if it appears in the list. Reopen the browser if macOS asks.",
    "In Safari, open Safari → Settings (or Preferences) → Websites → Microphone and set this website to Ask or Allow. In other browsers, check this website's permissions near the address bar.",
    "Return here and select Try Again."
  ];
  return [
    "Check the microphone permission in your browser's address bar or site settings.",
    "If needed, allow your browser to use the microphone in your device's privacy settings.",
    "Return here and select Try Again."
  ];
}


