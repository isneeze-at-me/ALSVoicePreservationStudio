import { inspectCapabilities } from "./capabilities.js";

// Use textContent for dynamic labels; never interpret external data as HTML.
const check = document.querySelector("#check");
const summary = document.querySelector("#check-summary");
const results = document.querySelector("#capabilities");
check.addEventListener("click", () => {
  try {
    const features = inspectCapabilities(window);
    const items = features.map(({label, available}) => {
      const item = document.createElement("li");
      item.textContent = label + ": " + (available ? "Available" : "Not detected");
      return item;
    });
    results.replaceChildren(...items);
    const missing = features.filter(feature => feature.required && !feature.available).length;
    summary.textContent = missing
      ? missing + " planned recording requirements were not detected. Try an updated browser over HTTPS."
      : "Core browser APIs detected. Actual recording and storage have not been tested.";
  } catch {
    results.replaceChildren();
    summary.textContent = "The browser prevented a capability check. Try another browser or review its privacy settings.";
  }
});

// Keep preview preferences in memory: no cookies or browser storage writes.
const size = document.querySelector("#text-size");
const contrast = document.querySelector("#contrast");
const settingsStatus = document.querySelector("#settings-status");
function applyAppearance() {
  document.documentElement.dataset.size = size.value;
  document.documentElement.dataset.contrast = contrast.value;
  settingsStatus.textContent = "Appearance updated.";
}
size.addEventListener("change", applyAppearance);
contrast.addEventListener("change", applyAppearance);
document.querySelector("#reset").addEventListener("click", () => {
  size.value = "standard";
  contrast.value = "standard";
  applyAppearance();
  settingsStatus.textContent = "Default appearance restored.";
});
