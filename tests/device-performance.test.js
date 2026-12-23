import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {recommendModel, runDeviceBenchmark, checkDevicePerformance, PERFORMANCE_KEY} from "../public/src/device-performance.js";

test("model recommendation is conservative on low and unknown memory", () => {
 assert.equal(recommendModel({cpuGflops:0}),null);
 assert.deepEqual(recommendModel({cpuGflops:10,gpuGflops:400}),{model:"tiny",backend:"wasm"});
 assert.deepEqual(recommendModel({cpuGflops:.5,memoryGB:8}),{model:"tiny",backend:"wasm"});
 assert.deepEqual(recommendModel({cpuGflops:2,memoryGB:4}),{model:"base",backend:"wasm"});
 assert.deepEqual(recommendModel({cpuGflops:2,memoryGB:4,gpuGflops:40}),{model:"base",backend:"webgpu"});
 assert.deepEqual(recommendModel({cpuGflops:2,memoryGB:8,gpuGflops:200}),{model:"small",backend:"webgpu"});
});
function workerWith(messages) {
 return class {
  constructor() { queueMicrotask(()=>messages.forEach(data=>this.onmessage({data}))); }
  terminate() { this.terminated = true; }
 };
}
test("a complete GPU measurement supersedes the CPU-only result", async()=>{
 const cpu={stage:"cpu",cpuGflops:2,memoryGB:8};
 const complete={...cpu,stage:"complete",gpuGflops:200};
 assert.deepEqual(await runDeviceBenchmark({WorkerClass:workerWith([cpu,complete]),timeoutMs:20}),complete);
});
test("a stalled GPU returns the CPU measurement and terminates worker",async()=>{
 const cpu={stage:"cpu",cpuGflops:2,memoryGB:4};
 let instance;
 class Worker {constructor(){instance=this;queueMicrotask(()=>this.onmessage({data:cpu}));}terminate(){this.terminated=true;}}
 assert.deepEqual(await runDeviceBenchmark({WorkerClass:Worker,timeoutMs:10}),cpu);
 assert.equal(instance.terminated,true);
});
test("unavailable worker or timeout never blocks recording",async()=>{
 class Broken {constructor(){throw new Error("disabled");}}
 assert.equal(await runDeviceBenchmark({WorkerClass:Broken,timeoutMs:10}),null);
 assert.equal(await runDeviceBenchmark({WorkerClass:workerWith([]),timeoutMs:10}),null);
 const status={}; const storage={removeItem(key){assert.equal(key,PERFORMANCE_KEY);}};
 assert.equal(await checkDevicePerformance(status,storage,{WorkerClass:Broken}),null);
 assert.match(status.textContent,/still continue/);
});
test("only the local recommendation and date are persisted",async()=>{
 let saved;
 const result=await checkDevicePerformance({}, {setItem(key,value){assert.equal(key,PERFORMANCE_KEY);saved=JSON.parse(value);}}, {
  WorkerClass:workerWith([{stage:"complete",cpuGflops:2,memoryGB:8,gpuGflops:200}]), timeoutMs:20});
 assert.deepEqual(result,{model:"small",backend:"webgpu"});
 assert.deepEqual(Object.keys(saved).sort(),["backend","checkedAt","model"]);
});
test("Getting Started starts the test on entry and waits alongside existing storage setup",()=>{
 const html=readFileSync(new URL("../public/help.html",import.meta.url),"utf8");
 const entry=readFileSync(new URL("../public/src/getting-started-entry.js",import.meta.url),"utf8");
 assert.match(html,/id="device-performance-status"[^>]*role="status"/);
 assert.match(html,/worker-src 'self'/);
 assert.match(html,/connect-src 'none'/);
 assert.match(entry,/const deviceCheck = checkDevicePerformance/);
 assert.match(entry,/Promise\.allSettled\(\[deviceCheck/);
 assert.match(entry,/requestStoragePersistence\(\)/);
});
