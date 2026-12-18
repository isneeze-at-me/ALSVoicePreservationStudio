import {openRecordingStore} from "./recording-storage.js?v=metadata-only";
import {recordingReadiness,microphonePermission} from "./record-readiness.js?v=storage-validation-1";
const link=document.getElementById("home-record"),status=document.getElementById("home-record-status");
let generation=0,permission=null;
function disable(message){link.removeAttribute("href");link.setAttribute("aria-disabled","true");status.textContent=message;}
function changed(){void refresh();}
async function refresh(){
 const v=++generation;disable("Checking recording setup…");let db;
 permission?.removeEventListener?.("change",changed);permission=null;
 try{db=await openRecordingStore();await db.probe();const result=await recordingReadiness(db);if(v!==generation)return;
 permission=result.permission||await microphonePermission();if(v!==generation)return;
 permission?.addEventListener?.("change",changed);
 if(!result.ready||permission?.state!=="granted"){disable(result.reason||"Confirm microphone permission in Getting Started.");return;}
 link.href="record.html";link.setAttribute("aria-disabled","false");status.textContent="Save your voice.";
 }catch{if(v===generation)disable("Local storage unavailable. Check Getting Started.");}finally{db?.close();}
}
link.addEventListener("click",event=>{if(link.getAttribute("aria-disabled")==="true")event.preventDefault();});
window.addEventListener("pageshow",()=>void refresh());
window.addEventListener("focus",()=>void refresh());
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void refresh();});
void refresh();

