// Report initialization failures instead of leaving the microphone test frozen.
const status=document.getElementById("quality-status");
try{
 await import("./comfort-guide.js?v=ambient-override-3");
}catch(error){
 status.textContent="Microphone test could not load. Refresh this page to retry. ("+(error?.message||"Module initialization failed")+")";
 status.classList.remove("sr-only");
}
