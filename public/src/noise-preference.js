import {validProfile} from "./noise-reduction.js";
const KEY="alsvoice-gentle-noise-v1";
// One session-scoped opt-in profile; never store raw sound. Treat storage as untrusted.
export function clearNoiseProfile(storage){try{storage.removeItem(KEY);return true;}catch{return false;}}
export function loadNoiseProfile(storage){try{const raw=storage.getItem(KEY);if(!raw||raw.length>60000)return null;const p=JSON.parse(raw);return validProfile(p)?p:null;}catch{return null;}}
export function saveNoiseProfile(storage,profile){if(!validProfile(profile)||!profile.deviceId)return false;try{storage.setItem(KEY,JSON.stringify(profile));return true;}catch{return false;}}
