/** Decode and apply fixed gain locally; no persistent storage. */
export async function boostedPreview(blob,proposedDb,context,isCurrent){
 if(!isCurrent())return null;
 const bytes=await blob.arrayBuffer();
 if(!isCurrent()){new Uint8Array(bytes).fill(0);return null;}
 const audio=await context.decodeAudioData(bytes);
 try{
  if(!isCurrent())return null;
  const channels=audio.numberOfChannels,n=audio.length;
  if(!channels||channels>8||!n||n/audio.sampleRate>42)throw Error("Invalid test audio");
  let peak=0;
  for(let c=0;c<channels;c++)for(const x of audio.getChannelData(c)){if(!Number.isFinite(x))throw Error("Invalid sample");peak=Math.max(peak,Math.abs(x));}
  const safeDb=peak>0?20*Math.log10(10**(-6/20)/peak):0;
  const gainDb=Math.min(proposedDb,safeDb);
  const multiplier=10**(gainDb/20),length=n*channels*2;
  if(length>128*1024*1024)throw Error("Test audio too large");
  const output=new ArrayBuffer(44+length),view=new DataView(output);
  const str=(offset,s)=>{for(let i=0;i<s.length;i++)view.setUint8(offset+i,s.charCodeAt(i));};
  str(0,"RIFF");view.setUint32(4,36+length,true);str(8,"WAVE");str(12,"fmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,audio.sampleRate,true);view.setUint32(28,audio.sampleRate*channels*2,true);view.setUint16(32,channels*2,true);view.setUint16(34,16,true);str(36,"data");view.setUint32(40,length,true);
  for(let c=0;c<channels;c++){const samples=audio.getChannelData(c);for(let i=0;i<n;i++){const x=Math.max(-1,Math.min(1,samples[i]*multiplier));view.setInt16(44+(i*channels+c)*2,Math.round(x*(x<0?32768:32767)),true);}}
  const wav=new Blob([output],{type:"audio/wav"});
  new Uint8Array(output).fill(0);
  return {blob:wav,gainDb};
 }finally{for(let c=0;c<audio.numberOfChannels;c++)audio.getChannelData(c).fill(0);}
}
