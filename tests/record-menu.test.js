import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../public/src/record-entry.js",import.meta.url),"utf8").replace(/^import .*;\n/gm,"");
const flush=()=>new Promise(resolve=>setTimeout(resolve,10));
function setup({home=true}={}){
 const nav={hidden:true},attrs={"aria-disabled":"true"},link={removeAttribute:key=>delete attrs[key],setAttribute:(key,value)=>attrs[key]=value,addEventListener(){},getAttribute:key=>attrs[key]},status={};
 const handlers={},permission={state:"granted",addEventListener:(event,fn)=>handlers.permission=fn,removeEventListener(){}};
 let ready=false,blocked=false;
 const sandbox=vm.createContext({
  document:{getElementById:id=>home?(id==="home-record"?link:status):null,querySelectorAll:()=>[nav],addEventListener(){}},
  window:{addEventListener:(event,fn)=>handlers[event]=fn},
  openRecordingStore:async()=>{if(blocked)throw Error("storage");return {probe:async()=>true,close(){}};},
  recordingReadiness:async()=>({ready,permission,reason:"Setup incomplete"}),
  microphonePermission:async()=>permission
 });
 vm.runInContext(source,sandbox);
 return {nav,attrs,link,handlers,permission,setReady:value=>ready=value,setBlocked:value=>blocked=value};
}
test("home and masthead share readiness and respond to permission and calibration changes",async()=>{
 const s=setup();await flush();assert.equal(s.nav.hidden,true);assert.equal(s.attrs["aria-disabled"],"true");
 s.setReady(true);s.handlers["recording-readiness-change"]();await flush();assert.equal(s.nav.hidden,false);assert.equal(s.attrs["aria-disabled"],"false");
 s.permission.state="denied";s.handlers.permission();await flush();assert.equal(s.nav.hidden,true);assert.equal(s.attrs["aria-disabled"],"true");
 s.permission.state="granted";s.handlers.focus();await flush();assert.equal(s.nav.hidden,false);
 s.setReady(false);s.handlers["recording-readiness-change"]();await flush();assert.equal(s.nav.hidden,true);
});
test("non-home pages use the identical gate and fail closed on inaccessible storage",async()=>{
 const s=setup({home:false});await flush();assert.equal(s.nav.hidden,true);
 s.setReady(true);s.handlers.pageshow();await flush();assert.equal(s.nav.hidden,false);
 s.setBlocked(true);s.handlers.focus();await flush();assert.equal(s.nav.hidden,true);
});
