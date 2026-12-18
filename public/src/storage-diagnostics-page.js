import {CHECKS,runStorageDiagnostics} from "./storage-diagnostics.js?v=storage-validation-1";
const button=document.getElementById("run-storage-tests"),summary=document.getElementById("storage-test-summary"),list=document.getElementById("storage-test-results");
const rows=new Map();
for(const [key,label] of CHECKS){
 const row=document.createElement("li");row.className="diagnostic-row";
 const name=document.createElement("strong");name.textContent=label;
 const state=document.createElement("span");state.className="diagnostic-state";state.textContent="Not tested";
 const detail=document.createElement("p");detail.className="diagnostic-detail";
 row.append(name,state,detail);list.append(row);rows.set(key,{state,detail});
}
const labels={running:"Testing",pass:"Pass",fail:"Fail",skip:"Not run",info:"Information"};
button.addEventListener("click",async()=>{
 if(button.getAttribute("aria-disabled")==="true")return;
 button.setAttribute("aria-disabled","true");button.textContent="Running tests…";
 summary.textContent="Running local storage diagnostics.";
 for(const {state,detail} of rows.values()){state.textContent="Not tested";delete state.dataset.state;detail.textContent="";}
 const outcomes=new Map();
 try{
  await runStorageDiagnostics((key,state,detail)=>{
   const row=rows.get(key);row.state.textContent=labels[state];row.state.dataset.state=state;row.detail.textContent=detail;outcomes.set(key,state);
  });
  const passed=[...outcomes.values()].filter(v=>v==="pass").length;
  const failed=[...outcomes.values()].filter(v=>v==="fail").length;
  const skipped=[...outcomes.values()].filter(v=>v==="skip").length;
  summary.textContent=failed||skipped?"Storage checks incomplete: "+passed+" passed, "+failed+" failed, "+skipped+" not run. Review the results.":"All "+passed+" required storage checks passed. Optional persistence information is shown below.";
 }catch{summary.textContent="Diagnostics could not finish. Review the results and try again.";}
 finally{button.setAttribute("aria-disabled","false");button.textContent="Run All Tests";}
});

