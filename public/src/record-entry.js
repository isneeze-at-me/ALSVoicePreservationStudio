import {openRecordingStore} from "./recording-storage.js?v=metadata-only";
import {testsReady} from "./calibration-tests.js?v=2";
// Update the actual link; record.html independently checks direct visits and
// clicks before storage lookup finishes. No microphone access on Home.
const link=document.getElementById("home-record");
if(link)void (async()=>{let db;try{db=await openRecordingStore();link.href=testsReady(await db.getCalibrationTests())?"record.html":"help.html?ambient=required";}catch{/* Record page reports storage errors. */}finally{db?.close();}})();
