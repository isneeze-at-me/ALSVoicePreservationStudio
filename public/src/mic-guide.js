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
  refresh.hidden = !ready();
  allow.textContent = busy ? "Checking microphone…" : attempted ? "Try Again" : "Enable Microphone";
  recovery.hidden = !failed || busy || ready();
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
  attempted = true; failed = false;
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
    stream = candidate; candidate = null;
    for (const event of ["ended","mute","unmute"]) track.addEventListener(event,()=>syncTrack(track));
    status.textContent = ready() ? "Microphone ready." : "Microphone temporarily unavailable.";
  } catch(error) {
    if (leaving || token !== generation) return;
    failed = true;
    status.textContent = error?.name === "NotAllowedError" ? "We need permission to use your microphone." : permissionMessage(error);
    recoverySteps.replaceChildren(...recoveryInstructions(navigator).map(text => { const li = document.createElement("li"); li.textContent = text; return li; }));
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
  if(event.persisted && media?.getUserMedia) { leaving=false; busy=false; invalidate(); status.textContent="Select Enable Microphone to continue."; render(); }
});
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="hidden" && !busy) { invalidate(); status.textContent="Microphone access paused. Enable it again when ready."; render(); }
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
        if(result.state==="denied" && !busy && stream) { invalidate(); status.textContent="Microphone permission was removed. Try again."; }
        render();
      });

    }).catch(()=>{});
  } catch {}
  // Never request permission on page load. A deliberate user activation is required.
  render();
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
