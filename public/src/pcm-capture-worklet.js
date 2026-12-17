import {pcmSample} from "./pcm-format.js";
/** Audio thread: first input channel, native context rate, one-second chunks.
 * Transferred buffers are acknowledged only after durable IDB commit.
 * Backpressure stops capture rather than dropping audio or growing memory.
 */
class StudioPCM extends AudioWorkletProcessor {
 constructor(){
  super();this.mode="idle";this.sequence=0;this.pending=new Set();
  this.capacity=Math.round(sampleRate);this.buffer=new ArrayBuffer(this.capacity*2);
  this.view=new DataView(this.buffer);this.used=0;
  this.levelFrames=0;this.levelPeak=0;this.levelWindow=Math.max(1,Math.round(sampleRate/20));
  this.port.onmessage=({data:m})=>{
   if(m.type==="ack"){this.pending.delete(m.sequence);return;}
   if(m.type==="start"&&this.mode==="idle"){this.mode="recording";this.levelFrames=0;this.levelPeak=0;this.reply(m);return;}
   if(m.type==="pause"&&this.mode==="recording"){this.mode="paused";this.flush();this.reply(m);return;}
   if(m.type==="resume"&&this.mode==="paused"){this.mode="recording";this.levelFrames=0;this.levelPeak=0;this.reply(m);return;}
   if(m.type==="stop"){this.mode="stopped";this.flush();this.reply(m);return;}
   this.port.postMessage({type:"error",message:"Invalid audio capture command."});
  };
 }
 reply(m){this.port.postMessage({type:"state",command:m.type,token:m.token,mode:this.mode});}
 flush(){
  if(!this.used)return;
  if(this.pending.size>=4){this.mode="failed";this.used=0;this.port.postMessage({type:"error",message:"Storage is too slow to save audio safely."});return;}
  const pcm=this.used===this.capacity?this.buffer:this.buffer.slice(0,this.used*2);
  const sequence=this.sequence++;this.pending.add(sequence);
  this.buffer=new ArrayBuffer(this.capacity*2);this.view=new DataView(this.buffer);this.used=0;
  this.port.postMessage({type:"chunk",sequence,pcm},[pcm]);
 }
 process(inputs,outputs){
  // No microphone monitoring through speakers, including during pauses.
  for(const output of outputs)for(const channel of output)channel.fill(0);
  if(this.mode!=="recording")return true;
  const input=inputs[0]?.[0];
  if(!input?.length){this.mode="failed";this.flush();this.port.postMessage({type:"error",message:"Microphone input stopped."});return true;}
  for(const value of input){
   const sample=pcmSample(value);
   this.view.setInt16(this.used++*2,sample,true);
   // Independent metering: lightweight scalar message every 50 ms, no PCM copy.
   this.levelPeak=Math.max(this.levelPeak,Math.abs(sample/(sample<0?32768:32767)));
   if(++this.levelFrames>=this.levelWindow){this.port.postMessage({type:"level",peak:this.levelPeak});this.levelFrames=0;this.levelPeak=0;}
   if(this.used===this.capacity){this.flush();if(this.mode==="failed")break;}
  }
  return true;
 }
}
registerProcessor("studio-pcm-v1",StudioPCM);
