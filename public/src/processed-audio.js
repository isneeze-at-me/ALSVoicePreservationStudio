import {OPTIONS} from "./processing-options.js?v=preserve-pauses-1";
export const MP3_BITRATE=192;
export const MP3_RATES=[32000,44100,48000];
export const processingChoices=choices=>Object.fromEntries(OPTIONS.map(({key})=>[key,Boolean(choices?.[key])]));
const check=signal=>{if(signal?.aborted)throw Error("Processing cancelled.");};
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
// Verify every MPEG-1 Layer III frame has the requested 192 kbps CBR header.
export function validateMp3Frames(bytes){
 let pos=0,count=0,rate;
 while(pos<bytes.length){
  if(pos+4>bytes.length||bytes[pos]!==255||(bytes[pos+1]&254)!==250||(bytes[pos+2]>>4)!==11)throw Error("MP3 is not 192 kbps MPEG-1 Layer III.");
  const sampleRate=[44100,48000,32000][(bytes[pos+2]>>2)&3];
  if(!sampleRate||rate&&rate!==sampleRate)throw Error("Invalid MP3 sample rate.");
  rate=sampleRate;const length=Math.floor(144000*MP3_BITRATE/rate)+((bytes[pos+2]>>1)&1);
  pos+=length;count++;
 }
 if(!count||pos!==bytes.length)throw Error("Incomplete MP3 encoding.");
 return {sampleRate:rate,frameCount:count};
}
// Use a band-limited browser resampler for non-MPEG-1 input rates. The
// standard 32/44.1/48 kHz microphone rates are encoded without resampling.
async function resample(pcm,sourceRate,targetRate,signal){
 if(sourceRate===targetRate)return pcm;
 const Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
 if(!Offline)throw Error("This browser cannot resample this recording for 192 kbps MP3.");
 const context=new Offline(1,Math.max(1,Math.round(pcm.length*targetRate/sourceRate)),targetRate);
 const buffer=context.createBuffer(1,pcm.length,sourceRate),channel=buffer.getChannelData(0);
 for(let i=0;i<pcm.length;i++)channel[i]=pcm[i]/32768;
 const node=context.createBufferSource();node.buffer=buffer;node.connect(context.destination);node.start();
 const rendered=await context.startRendering();check(signal);
 return Int16Array.from(rendered.getChannelData(0),x=>Math.max(-32768,Math.min(32767,Math.round(x*32768))));
}
export async function encodeProcessedMp3(wav,{signal,onProgress=()=>{},Encoder=globalThis.lamejs?.Mp3Encoder}={}){
 check(signal);if(!Encoder)throw Error("Local MP3 encoder unavailable.");
 const data=new DataView(await wav.blob.slice(44).arrayBuffer());check(signal);
 const pcm=new Int16Array(wav.frames);for(let i=0;i<pcm.length;i++)pcm[i]=data.getInt16(i*2,true);
 const rate=MP3_RATES.includes(wav.sampleRate)?wav.sampleRate:wav.sampleRate>44100?48000:44100;
 const samples=await resample(pcm,wav.sampleRate,rate,signal);
 const encoder=new Encoder(1,rate,MP3_BITRATE),chunks=[];
 for(let i=0;i<samples.length;i+=1152){
  check(signal);const part=encoder.encodeBuffer(samples.subarray(i,i+1152));if(part.length)chunks.push(new Uint8Array(part));
  if(i%(1152*24)===0){onProgress(i/samples.length);await yieldUI();}
 }
 check(signal);const last=encoder.flush();if(last.length)chunks.push(new Uint8Array(last));
 const blob=new Blob(chunks,{type:"audio/mpeg"});const bytes=new Uint8Array(await blob.arrayBuffer());check(signal);
 const verified=validateMp3Frames(bytes);if(verified.sampleRate!==rate)throw Error("MP3 encoder changed the requested sample rate.");
 onProgress(1);return {blob,frames:samples.length,sampleRate:rate,bitrate:MP3_BITRATE};
}
