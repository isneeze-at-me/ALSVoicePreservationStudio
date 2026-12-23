import {syncAcapelaPackage,syncMessageBankingPackage} from "./acapela-export.js?v=save-all-1";
export function startAcapelaSync({getStore,status,choose,chooseFolder,canRun=()=>true}){
 let running=false,controller=null,blockedUntil=0,hasError=false;
 const text=message=>{if(status){if(status.textContent!==message)status.textContent=message;status.hidden=!message;}};
 text("");
 const supported=typeof globalThis.showDirectoryPicker==="function";
 if(!supported){text("Automatic message bank ZIP saving requires a browser with folder access, such as Chrome or Edge.");if(choose)choose.hidden=true;return {run:()=>{},stop:()=>{}};}
 const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("alsvoice-transcription-v1"):null;
 const stop=()=>controller?.abort();
 channel?.addEventListener("message",({data})=>{if(data==="capture"){blockedUntil=Date.now()+3000;stop();}});
 async function run(){
  if(running||document.hidden||!canRun()||Date.now()<blockedUntil)return;
  const store=getStore();if(!store)return;
  running=true;controller=new AbortController();const signal=controller.signal;
  try{
   const work=async()=>{if(signal.aborted)return;const result=await syncAcapelaPackage(store,{signal,onStatus:text});if(!signal.aborted)await syncMessageBankingPackage(store,{signal,onStatus:text});if(choose)choose.hidden=result!=="permission";if(hasError)text("");hasError=false;};
   if(navigator.locks)await navigator.locks.request("alsvoice-acapela-export",{ifAvailable:true},lock=>lock?work():undefined);
   else await work();
  }catch(e){if(!signal.aborted){text("Message bank ZIP could not be updated: "+(e.message||"Check device storage and folder access."));hasError=true;}if(choose)choose.hidden=false;}
  finally{controller=null;running=false;}
 }
 if(choose)choose.addEventListener("click",async()=>{try{
  if(await chooseFolder?.())void run();
 }catch(e){if(e?.name!=="AbortError")text("Folder access was not granted. Select Choose Save Folder again.");}});
 setInterval(()=>void run(),4000);
 document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();else void run();});
 window.addEventListener("pagehide",stop);
 window.addEventListener("pageshow",()=>void run());
 return {run,stop};
}
