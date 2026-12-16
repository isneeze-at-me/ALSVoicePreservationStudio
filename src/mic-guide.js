import { audioInputs, activeInput, stopStream, permissionMessage } from "./microphone-selection.js";

// Keep the permission-check stream open only on this step, so removal/revocation
// can disable Next. Never consume samples, encode audio or send data.
const media = navigator.mediaDevices;
const status = document.querySelector("#mic-status");
const list = document.querySelector("#mic-list");
const refresh = document.querySelector("#mic-refresh");
const next = document.querySelector("#mic-next");
let stream = null;
let selected = null;
let devices = [];
let generation = 0;
let busy = false;
let leaving = false;
const selectionKey = "alsvoice-selected-mic-v1";

function ready() {
  return Boolean(selected && stream?.getAudioTracks().some(t => t.readyState === "live" && !t.muted));
}
function invalidate() {
  next.disabled = true;
  selected = null;
  stopStream(stream);
  stream = null;
  try { sessionStorage.removeItem(selectionKey); } catch { /* Storage may be unavailable. */ }
}
function render() {
  // Preserve keyboard focus when possible after a list update.
  const focusedId = document.activeElement?.dataset?.deviceId;
  list.replaceChildren(...devices.map((device, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mic-device";
    button.dataset.deviceId = device.deviceId;
    button.disabled = busy;
    const isSelected = selected === device.deviceId && ready();
    button.setAttribute("aria-pressed", String(isSelected));
    const name = document.createElement("span");
    name.textContent = device.label || "Microphone " + (index + 1);
    button.append(name);
    if (isSelected) {
      const tag = document.createElement("span");
      tag.className = "mic-selected";
      tag.textContent = "✓ Selected";
      button.append(tag);
    }
    button.addEventListener("click", () => openMicrophone(device.deviceId));
    return button;
  }));
  next.disabled = busy || !ready();
  refresh.disabled = busy;
  if (focusedId) Array.from(list.children).find(b => b.dataset.deviceId === focusedId && !b.disabled)?.focus();
}
async function openMicrophone(id = null) {
  const token = ++generation;
  busy = true;
  invalidate();
  status.textContent = "Checking microphone access…";
  render();
  let candidate = null;
  try {
    // exact prevents silently switching to another microphone on selection failure.
    candidate = await media.getUserMedia({audio: id ? {deviceId:{exact:id}} : true, video:false});
    if (leaving || token !== generation) return;
    const track = candidate.getAudioTracks()[0];
    if (!track || track.readyState !== "live") throw new Error("No live microphone track");
    devices = audioInputs(await media.enumerateDevices());
    if (leaving || token !== generation) return;
    const match = activeInput(devices, track.getSettings(), track.label);
    // A successful exact constraint also verifies the selected ID if settings omit it.
    const verified = match?.deviceId || (id && devices.some(d => d.deviceId === id) ? id : null);
    if (!verified) {
      status.textContent = devices.length ? "Choose a microphone from the list." : "No selectable microphone found. Refresh to try again.";
      return;
    }
    stream = candidate;
    candidate = null;
    selected = verified;
    function updateAvailability() {
      if (stream?.getAudioTracks()[0] !== track) return;
      if (track.readyState !== "live") {
        invalidate();
        status.textContent = "Microphone disconnected. Refresh or choose another microphone.";
      } else {
        status.textContent = ready() ? "Microphone ready." : "Microphone temporarily unavailable.";
      }
      render();
    }
    track.addEventListener("ended", updateAvailability);
    track.addEventListener("mute", updateAvailability);
    track.addEventListener("unmute", updateAvailability);
    status.textContent = ready() ? "Microphone ready." : "Microphone temporarily unavailable.";
  } catch(error) {
    if (leaving || token !== generation) return;
    status.textContent = permissionMessage(error);
    try { devices = audioInputs(await media.enumerateDevices()); } catch { devices = []; }
  } finally {
    stopStream(candidate);
    if (token === generation && !leaving) { busy = false; render(); }
  }
}
async function refreshDevices() {
  if (busy || leaving) return;
  // Refresh attempts the current selection first, otherwise the OS/browser default.
  await openMicrophone(selected);
}
async function onDeviceChange() {
  if (busy || leaving) return;
  try {
    devices = audioInputs(await media.enumerateDevices());
    if (leaving || busy) return;
    if (selected && !devices.some(d => d.deviceId === selected)) {
      invalidate();
      status.textContent = "Microphone disconnected. Choose another microphone.";
    }
    render();
  } catch {
    invalidate();
    status.textContent = "Could not refresh microphones. Try again.";
    render();
  }
}
function release() {
  leaving = true;
  generation++;
  stopStream(stream);
  stream = null;
}
next.addEventListener("click", () => {
  if (!ready() || busy) return;
  // Tab-local preference for subsequent guide steps; no audio or device name saved.
  // Later capture must revalidate this ID and permission before use.
  try { sessionStorage.setItem(selectionKey, selected); } catch { /* Later steps must reselect if blocked. */ }
  release();
  location.href = "guide-step-2.html";
});
refresh.addEventListener("click", refreshDevices);
window.addEventListener("pagehide", release);
window.addEventListener("pageshow", event => {
  if (event.persisted && media?.getUserMedia && media?.enumerateDevices) {
    leaving = false; busy = false; openMicrophone();
  }
});
if (!media?.getUserMedia || !media?.enumerateDevices || !window.isSecureContext) {
  status.textContent = "Microphone access needs a supported browser and a secure website (HTTPS or localhost).";
  refresh.disabled = true;
} else {
  media.addEventListener?.("devicechange", onDeviceChange);
  // Request permission on entering the microphone setup step. Some browsers
  // require a user gesture; Refresh microphones provides a direct retry.
  openMicrophone();
}
