import {openRecordingStore} from "./recording-storage.js?v=backup-management-1";
import {refreshBackupStatus} from "./backup-history.js";
const status=document.getElementById("hub-backup-status");
let db=null,closed=false;
async function load(){
 try{db=await openRecordingStore({onVersionChange:()=>{db=null;status.textContent="Storage changed. Reload this page.";}});if(closed){db.close();return;}await refreshBackupStatus(db,status);}
 catch{status.textContent="Backup status unavailable. You can still select a backup or restore option.";}
}
window.addEventListener("pagehide",()=>{closed=true;db?.close();db=null;});
window.addEventListener("pageshow",e=>{if(e.persisted)window.location.reload();});
void load();
