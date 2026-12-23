import {installMediaButtonIcons} from "./media-button-icons.js?v=1";
import "./record-entry.js?v=record-menu-2";
import { inspectCapabilities } from "./capabilities.js";

// Only initialize controls present on the current page; no microphone or network access.
const check = document.querySelector("#check");
if (check) {
  const summary = document.querySelector("#check-summary");
  const results = document.querySelector("#capabilities");
  check.addEventListener("click", () => {
    try {
      const features = inspectCapabilities(window);
      results.replaceChildren(...features.map(({label, available}) => {
        const item = document.createElement("li");
        item.textContent = label + ": " + (available ? "Available" : "Not detected");
        return item;
      }));
      summary.textContent = features.some(f => f.required && !f.available)
        ? "Some required features were not detected. See technical details."
        : "Basic browser features detected. Recording still needs testing.";
    } catch {
      results.replaceChildren();
      summary.textContent = "Device check unavailable. Try another browser.";
    }
  });
}

// Store only enumerated appearance preferences, never personal or audio data.
const key = "alsvoice-appearance-v1";
const allowedSize = ["standard","large","extra"];
const allowedContrast = ["standard","high"];
let preference = {size:"standard",contrast:"standard"};
try {
  const saved = JSON.parse(localStorage.getItem(key) || "null");
  if (saved && allowedSize.includes(saved.size) && allowedContrast.includes(saved.contrast)) preference = saved;
} catch { /* Storage may be blocked; use defaults. */ }
function applyAppearance() {
  document.documentElement.dataset.size = preference.size;
  document.documentElement.dataset.contrast = preference.contrast;
}
applyAppearance();
const size = document.querySelector("#text-size");
const contrast = document.querySelector("#contrast");
if (size && contrast) {
  const status = document.querySelector("#settings-status");
  size.value = preference.size; contrast.value = preference.contrast;
  function save() {
    preference = {size:size.value,contrast:contrast.value};
    applyAppearance();
    try { localStorage.setItem(key,JSON.stringify(preference)); status.textContent = "Appearance saved."; }
    catch { status.textContent = "Appearance changed for this page only."; }
  }
  size.addEventListener("change",save);
  contrast.addEventListener("change",save);
  document.querySelector("#reset").addEventListener("click",()=>{size.value="standard";contrast.value="standard";save();});
}

// Keep the copyright current using the device clock; no network request.
for (const year of document.querySelectorAll("[data-copyright-year]")) year.textContent = String(new Date().getFullYear());

// The media icon follows the button’s existing label as recording/playback changes.
installMediaButtonIcons(document.body);
