import test from "node:test";import assert from "node:assert/strict";
test("worklet captures original PCM, flushes pause and stop, and never monitors audio",async()=>{
 const messages=[];let Worklet;
 globalThis.sampleRate=8000;globalThis.AudioWorkletProcessor=class{constructor(){this.port={postMessage:m=>messages.push(m)};}};
 globalThis.registerProcessor=(name,ctor)=>{assert.equal(name,"studio-pcm-v1");Worklet=ctor;};
 try{
  await import("../public/src/pcm-capture-worklet.js");
  const w=new Worklet(),cmd=(type,token)=>w.port.onmessage({data:{type,token}});
  cmd("start",1);const output=new Float32Array(4).fill(1);
  w.process([[Float32Array.of(-1,.5,0,1)]],[[output]]);
  assert.deepEqual([...output],[0,0,0,0]);cmd("pause",2);
  const first=messages.find(m=>m.type==="chunk");assert.equal(first.sequence,0);assert.equal(first.pcm.byteLength,8);assert.equal(new DataView(first.pcm).getInt16(0,true),-32768);
  w.process([[Float32Array.of(.5,.5)]],[[output]]);cmd("resume",3);
  w.process([[Float32Array.of(.25)]],[[output]]);cmd("stop",4);
  const chunks=messages.filter(m=>m.type==="chunk");assert.equal(chunks.length,2);assert.equal(chunks[1].pcm.byteLength,2);assert.equal(chunks[1].sequence,1);
  const slow=new Worklet();slow.port.onmessage({data:{type:"start",token:1}});for(let i=0;i<5;i++)slow.process([[new Float32Array(8000)]],[[output]]);assert.equal(slow.mode,"failed");assert.ok(messages.some(m=>m.type==="error"));
 }finally{delete globalThis.sampleRate;delete globalThis.AudioWorkletProcessor;delete globalThis.registerProcessor;}
});
