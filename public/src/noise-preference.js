import {validProfile} from "./noise-reduction.js?v=mic-repair-1";
const KEY="alsvoice-noise-calibration-v2";
const LEGACY_KEY="alsvoice-gentle-noise-v1";
// Calibration data only, not an enhancement preference. A future post-production
// screen must explicitly opt in to processing each enhanced copy. No raw sound.
export function clearNoiseProfile(storage){try{storage.removeItem(KEY);storage.removeItem(LEGACY_KEY);return true;}catch{return false;}}
export function loadNoiseProfile(storage){try{const raw=storage.getItem(KEY);if(!raw||raw.length>60000)return null;const p=JSON.parse(raw);return validProfile(p)?p:null;}catch{return null;}}
export function saveNoiseProfile(storage,profile){if(!validProfile(profile)||!profile.deviceId)return false;try{storage.setItem(KEY,JSON.stringify(profile));return true;}catch{return false;}}
