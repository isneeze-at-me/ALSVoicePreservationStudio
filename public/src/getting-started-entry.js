import {checkDevicePerformance} from "./device-performance.js?v=1";
import {requestStoragePersistence} from "./recording-storage.js?v=durability-1";
const notice=document.getElementById("ambient-required-notice");if(notice&&new URLSearchParams(location.search).get("ambient")==="required")notice.hidden=false;

let storage;
try { storage = window.localStorage; } catch { /* Storage optional. */ }
const deviceCheck = checkDevicePerformance(document.getElementById("device-performance-status"), storage);

// Request protection during the existing explicit setup action, not on page load.
const start=document.querySelector(".quickstart-start");let pending=false;
start?.addEventListener("click",async event=>{
 if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 event.preventDefault();if(pending)return;pending=true;
 try{await Promise.allSettled([deviceCheck, Promise.race([requestStoragePersistence(),new Promise(resolve=>setTimeout(resolve,2500))])]);}
 finally{location.href=start.href;}
});
