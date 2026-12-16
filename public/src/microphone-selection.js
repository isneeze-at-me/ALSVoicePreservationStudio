/**
 * Helpers for local microphone discovery. No recording or network operations.
 * Browser device IDs are opaque, origin-scoped identifiers, not hardware serial numbers.
 */
export function audioInputs(devices) {
  return devices.filter(device => device.kind === "audioinput" && device.deviceId);
}
export function activeInput(devices, settings, label) {
  const inputs = audioInputs(devices);
  // Prefer the actual track's ID. Labels may be duplicated and are not proof of identity.
  if (settings.deviceId) return inputs.find(d => d.deviceId === settings.deviceId) || null;
  const matches = inputs.filter(d => d.label && d.label === label);
  return matches.length === 1 ? matches[0] : null;
}
export function stopStream(stream) {
  stream?.getTracks().forEach(track => track.stop());
}
export function permissionMessage(error) {
  switch (error?.name) {
    case "NotAllowedError": return "Microphone access was not granted. Allow microphone access in your browser, then try again.";
    case "NotFoundError": return "No microphone was found. Connect a microphone and refresh.";
    case "NotReadableError": return "Your microphone could not be opened. Check that it is connected and not busy, then try again.";
    case "OverconstrainedError": return "That microphone is no longer available. Refresh and choose another.";
    default: return "Could not access your microphone. Check your browser settings and try again.";
  }
}

/** Reserved UI key, never passed as a hardware deviceId constraint. */
export const SYSTEM_MIC = "alsvoice:system-input";
/** A live default stream is usable even if the browser conceals its device ID. */
export function visibleInputs(devices, track) {
  const inputs = audioInputs(devices);
  if (track && !activeInput(inputs, track.getSettings?.() || {}, track.label)) {
    return [{kind:"audioinput",deviceId:SYSTEM_MIC,label:track.label || "Current system microphone"},...inputs];
  }
  return inputs;
}
