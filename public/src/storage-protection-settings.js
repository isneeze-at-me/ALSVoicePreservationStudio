import {protectionStatus} from "./storage-protection.js?v=1";
import {requestStoragePersistence} from "./recording-storage.js?v=durability-1";
const status=document.getElementById("storage-protection-status"),button=document.getElementById("storage-protection-request");
let busy=false;
function show(result){
 status.textContent=result==="granted"?"Browser storage protection enabled.":result==="unsupported"?"This browser does not offer storage protection controls.":result==="unavailable"?"Browser storage protection could not be checked.":"Browser storage protection is not enabled.";
 button.hidden=result==="granted"||result==="unsupported";button.disabled=busy;
}
async function refresh(){if(!busy)show(await protectionStatus());}
button.addEventListener("click",async()=>{if(busy)return;busy=true;button.disabled=true;try{const result=await requestStoragePersistence();show(result);}finally{busy=false;button.disabled=false;}});
window.addEventListener("pageshow",()=>void refresh());void refresh();
