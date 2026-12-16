/**
 * Classify browser-provided platform hints locally. These are advisory only,
 * never a hardware inventory, permission check or security decision.
 * @param {Navigator} nav Browser navigator or synthetic test fixture.
 * @returns {Promise<{platform:string, version:string}>} UI option and optional version label.
 */
export async function detectDevice(nav) {
  const ua = nav.userAgent || "";
  const platform = nav.userAgentData?.platform || nav.platform || "";
  // Mobile Safari may expose a version in its UA; desktop-mode iPad may not.
  const ios = ua.match(/(?:CPU(?: iPhone)? OS|iPhone OS) (\d+(?:_\d+){0,2})/i)?.[1]?.replaceAll("_",".") || "";
  if (/iPad/i.test(ua) || (/Mac/i.test(platform) && nav.maxTouchPoints > 1)) return {platform:"ipad",version:ios ? "iPadOS "+ios : ""};
  if (/iPhone|iPod/i.test(ua)) return {platform:"iphone",version:ios ? "iOS "+ios : ""};
  let hint = "";
  try {
    // Request only the OS version, not model, architecture or other identifiers.
    hint = (await nav.userAgentData?.getHighEntropyValues?.(["platformVersion"]))?.platformVersion || "";
  } catch { /* Privacy settings may prevent hints; manual selection remains available. */ }
  const version = /^\d+(\.\d+){0,3}$/.test(hint) ? hint : "";
  const major = Number(version.split(".")[0]);
  if (/Windows|Win32|Win64/i.test(platform+" "+ua)) {
    // Windows UA NT 10.0 is shared by Windows 10 and 11. Client hints use a different numbering scheme.
    return {platform:major >= 13 ? "win11" : major >= 1 && major <= 10 ? "win10" : "windows",version:""};
  }
  if (/Android/i.test(platform+" "+ua)) {
    // Reduced Chromium UAs commonly report Android 10 regardless of actual OS.
    const reported = ua.match(/Android (\d+(?:\.\d+){0,2})/i)?.[1] || "";
    const fallback = /Chrome|Chromium|CriOS|EdgA/i.test(ua) && reported === "10" ? "" : reported;
    return {platform:"android",version:version && major > 0 ? "Android "+version : fallback ? "Android "+fallback : ""};
  }
  if (/CrOS|Chrome OS|Chromium OS/i.test(platform+" "+ua)) return {platform:"chromeos",version:""};
  if (/Mac/i.test(platform+" "+ua)) {
    const reported = ua.match(/Mac OS X (\d+(?:[_.]\d+){0,2})/i)?.[1]?.replaceAll("_",".") || "";
    // Modern browsers often freeze this value at 10.15.7; never assume Catalina.
    const actual = version && major >= 10 ? version : reported && reported !== "10.15.7" && Number(reported.split(".")[0]) >= 10 ? reported : "";
    const macMajor = Number(actual.split(".")[0]);
    return {platform:macMajor >= 13 ? "mac-new" : macMajor >= 10 && macMajor <= 12 ? "mac-old" : "mac",version:actual ? "macOS "+actual : ""};
  }
  if (/Linux/i.test(platform+" "+ua)) return {platform:"linux",version:""};
  return {platform:"other",version:""};
}

/** Local guidance only; external devices may require a compatible adapter or OS routing. */
export function microphoneInstructions(platform, external) {
  const connect = external ? ["Connect your microphone. For Bluetooth, pair it in your device settings first."] : [];
  const common = ["Keep the microphone comfortably near your mouth without touching it.","Continue through the guide to test your microphone."];
  const mobile = ["If your browser asks for microphone permission during the test, choose Allow."];
  const instructions = {
    win11:["Open Start → Settings → System → Sound.","Under Input, select the microphone you want to use.","Speak normally and check the input level. If needed, open Privacy & security → Microphone and allow microphone access for apps and desktop apps."],
    win10:["Open Start → Settings → System → Sound.","Under Input, choose your microphone and watch Test your microphone as you speak.","If needed, open Settings → Privacy → Microphone and allow access for apps and desktop apps."],
    windows:["Open Start → Settings → System → Sound.","Under Input, choose your microphone and check the input level.","If access is blocked, search Settings for Microphone privacy settings."],
    "mac-new":["Open Apple menu → System Settings → Sound → Input.","Choose your microphone and speak normally to check the input level.","If access is blocked, open Privacy & Security → Microphone and allow your browser."],
    "mac-old":["Open Apple menu → System Preferences → Sound → Input.","Choose your microphone and check the input level.","If access is blocked, open Security & Privacy → Privacy → Microphone and allow your browser."],
    mac:["Open the Apple menu, then System Settings (or System Preferences on older Macs) → Sound → Input.","Choose your microphone and check the input level.","If access is blocked, search your Mac settings for microphone privacy."],
    iphone:["Your iPhone normally chooses the microphone automatically.",...mobile,"If access is blocked, review microphone permissions in Settings and your browser's website settings."],
    ipad:["Your iPad normally chooses the microphone automatically.",...mobile,"If access is blocked, review microphone permissions in Settings and your browser's website settings."],
    android:["Your Android device normally chooses the microphone automatically.",...mobile,"If access is blocked, open Settings → Apps → your browser → Permissions → Microphone. Menu names vary by manufacturer."],
    chromeos:["Open the time/status area and the audio settings.","Under Input, select your microphone if a choice is available.","If access is blocked, check microphone access in Settings → Privacy and security."],
    linux:["Open your desktop's sound settings and find Input.","Choose your microphone and check the input level.","If access is blocked, review browser microphone permissions."],
    other:["Check your device's sound or microphone settings if available.",...mobile]
  };
  const portable = ["iphone","ipad","android"].includes(platform);
  return [...connect,...(external && portable ? ["Use a compatible USB or audio adapter if needed. Mobile browsers may not offer a microphone selector."] : []),...(instructions[platform] || instructions.other),...common];
}
