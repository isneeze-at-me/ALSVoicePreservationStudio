import {testsReady} from "./calibration-tests.js?v=storage-validation-1";
/** Never request microphone access on Home. Unknown permission is not granted.
 * Browsers without the microphone Permissions API must use an explicit check
 * in Getting Started; a previous grant cannot prove current permission. */
export async function microphonePermission(nav=globalThis.navigator){
 try{return await nav.permissions.query({name:"microphone"});}catch{return null;}
}
export async function recordingReadiness(db,nav=globalThis.navigator){
 const tests=await db.getCalibrationTests();
 if(!testsReady(tests))return {ready:false,reason:"Complete Getting Started first."};
 const permission=await microphonePermission(nav);
 if(permission?.state!=="granted")return {ready:false,reason:"Confirm microphone permission in Getting Started.",permission};
 return {ready:true,deviceId:tests.voice.deviceId,permission};
}

