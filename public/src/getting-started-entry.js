import {requestStoragePersistence} from "./recording-storage.js?v=durability-1";
const notice=document.getElementById("ambient-required-notice");if(notice&&new URLSearchParams(location.search).get("ambient")==="required")notice.hidden=false;

// Request protection during the existing explicit setup action, not on page load.
const start=document.querySelector(".quickstart-start");let pending=false;
start?.addEventListener("click",async event=>{
 if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 event.preventDefault();if(pending)return;pending=true;
 try{await Promise.race([requestStoragePersistence(),new Promise(resolve=>setTimeout(resolve,2500))]);}
 finally{location.href=start.href;}
});
