/**
 * Inspect feature availability without requesting microphone access, opening
 * storage, collecting identifiers or transmitting any data.
 * @param {Window} environment Browser window (injectable for unit tests).
 * @returns {{label:string, available:boolean, required:boolean}[]} Feature flags;
 * availability does not imply permission, usable quota or correct behavior.
 */
export function inspectCapabilities(environment) {
  const nav = environment.navigator ?? {};
  const audio = environment.AudioContext ?? environment.webkitAudioContext;
  return [
    { label: "Secure context (HTTPS or localhost)", available: environment.isSecureContext === true, required: true },
    { label: "Microphone API", available: typeof nav.mediaDevices?.getUserMedia === "function", required: true },
    { label: "Web Audio API", available: typeof audio === "function", required: true },
    { label: "AudioWorklet API", available: typeof environment.AudioWorkletNode === "function", required: true },
    { label: "IndexedDB local storage", available: Boolean(environment.indexedDB), required: true },
    { label: "File download APIs", available: typeof environment.Blob === "function" && typeof environment.URL?.createObjectURL === "function", required: true },
    { label: "Origin-private file storage (optional)", available: typeof nav.storage?.getDirectory === "function", required: false },
    { label: "Persistent storage request (optional)", available: typeof nav.storage?.persist === "function", required: false },
    { label: "Web Crypto (optional encrypted backup)", available: Boolean(environment.crypto?.subtle), required: false },
    { label: "Screen wake lock (optional)", available: typeof nav.wakeLock?.request === "function", required: false }
  ];
}
