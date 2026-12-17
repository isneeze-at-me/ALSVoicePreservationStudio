import {CAPTURE_CHECKS,runCaptureDiagnostics} from "./capture-diagnostics.js";
const $=id=>document.getElementById(id),button=$("run-capture-tests"),cancel=$("cancel-capture-tests"),summary=$("capture-test-summary"),prompt=$("capture-test-prompt"),list=$("capture-test-results");
const rows=new Map();let active=null;
for(const [key,label] of CAPTURE_CHECKS){
 const row=document.createElement("li");row.className="diagnostic-row";
 const name=document.createElement("strong");name.textContent=label;
 const state=document.createElement("span");state.className="diagnostic-state";state.textContent="Not tested";
 const detail=document.createElement("p");detail.className="diagnostic-detail";
 row.append(name,state,detail);list.append(row);rows.set(key,{state,detail});
}
const labels={running:"Testing",pass:"Pass",fail:"Fail",skip:"Not run"};
button.addEventListener("click",async()=>{
 if(active)return;
 const run=new AbortController();active=run;button.setAttribute("aria-disabled","true");button.textContent="Running tests…";cancel.disabled=false;
 for(const {state,detail} of rows.values()){state.textContent="Not tested";delete state.dataset.state;detail.textContent="";}
 summary.textContent="Running microphone diagnostics.";prompt.textContent="";
 const outcomes=new Map();
 try{
  await runCaptureDiagnostics((key,state,detail)=>{
   const row=rows.get(key);row.state.textContent=labels[state];row.state.dataset.state=state;row.detail.textContent=detail;outcomes.set(key,state);
  },{signal:run.signal,onPrompt:message=>{prompt.textContent=message;}});
  const passed=[...outcomes.values()].filter(v=>v==="pass").length;
  summary.textContent=run.signal.aborted?"Test cancelled. Check the cleanup result.":passed===CAPTURE_CHECKS.length?"All "+passed+" capture diagnostics passed.":"Capture checks incomplete: "+passed+" of "+CAPTURE_CHECKS.length+" passed. Review the results.";
 }catch{summary.textContent="Diagnostics could not finish. Review the results.";}
 finally{active=null;button.setAttribute("aria-disabled","false");button.textContent="Run All Tests";cancel.disabled=true;prompt.textContent="";}
});
cancel.addEventListener("click",()=>active?.abort());
window.addEventListener("pagehide",()=>active?.abort());
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")active?.abort();});
