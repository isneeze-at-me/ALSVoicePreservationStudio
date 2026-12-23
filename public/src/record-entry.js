import {openRecordingStore} from "./recording-storage.js?v=persistent-crop-1";
import {recordingReadiness,microphonePermission} from "./record-readiness.js?v=storage-validation-1";

// Home's Record card and every masthead Record link share one readiness result.
const link=document.getElementById("home-record"),status=document.getElementById("home-record-status");
const navLinks=[...document.querySelectorAll("[data-record-nav]")];
let generation=0,permission=null;
function disable(message){
 for(const nav of navLinks){nav.setAttribute("aria-disabled","true");nav.title=message;}
 if(link){link.removeAttribute("href");link.setAttribute("aria-disabled","true");}
 if(status)status.textContent=message;
}
function enable(){
 for(const nav of navLinks){nav.setAttribute("aria-disabled","false");nav.removeAttribute("title");}
 if(link){link.href="record.html";link.setAttribute("aria-disabled","false");}
 if(status)status.textContent="Save your voice.";
}
function changed(){void refresh();}
async function refresh(){
 const v=++generation;disable("Checking recording setup…");let db;
 permission?.removeEventListener?.("change",changed);permission=null;
 try{db=await openRecordingStore();await db.probe();const result=await recordingReadiness(db);if(v!==generation)return;
  const nextPermission=result.permission||await microphonePermission();if(v!==generation)return;
  permission=nextPermission;permission?.addEventListener?.("change",changed);
  if(!result.ready||permission?.state!=="granted"){disable(result.reason||"Confirm microphone permission in Getting Started.");return;}
  enable();
 }catch{if(v===generation)disable("Local storage unavailable. Check Getting Started.");}finally{db?.close();}
}
for(const control of [...navLinks,link].filter(Boolean))control.addEventListener("click",event=>{if(control.getAttribute("aria-disabled")==="true")event.preventDefault();});
window.addEventListener("pageshow",changed);
window.addEventListener("focus",changed);
window.addEventListener("recording-readiness-change",changed);
window.addEventListener("pagehide",()=>{generation++;permission?.removeEventListener?.("change",changed);permission=null;disable("Checking recording setup…");});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void refresh();});
if(link||navLinks.length)void refresh();
