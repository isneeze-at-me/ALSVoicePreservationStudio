/** Optional offline spectral noise reduction. No audio storage or network.
 * Same Hann-window FFT for calibration and processing. Power is unnormalized
 * but comparable for equal FFT size and sample rate. Original PCM is untouched.
 */
export const FFT_SIZE=2048;
export const MIN_GAIN=10**(-6/20);
const HOP=FFT_SIZE/2;
const window=Float64Array.from({length:FFT_SIZE},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/FFT_SIZE));
function fft(re,im,inverse=false){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
 for(let len=2;len<=n;len*=2){
  const theta=(inverse?2:-2)*Math.PI/len;
  for(let i=0;i<n;i+=len)for(let j=0;j<len/2;j++){
   const c=Math.cos(theta*j),s=Math.sin(theta*j),a=i+j,b=a+len/2;
   const x=re[b]*c-im[b]*s,y=re[b]*s+im[b]*c;
   re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y;
  }
 }
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}
function spectrum(samples,offset=0){
 const re=new Float64Array(FFT_SIZE),im=new Float64Array(FFT_SIZE);
 for(let i=0;i<FFT_SIZE;i++)re[i]=(samples[offset+i]||0)*window[i];
 fft(re,im);return {re,im};
}
export function noisePower(samples,{short=false}={}){
 if(samples.length!==FFT_SIZE&&(!short||samples.length<1||samples.length>FFT_SIZE))throw Error("Unexpected calibration frame size");
 let re,im;
 if(samples.length===FFT_SIZE)({re,im}=spectrum(samples));
 else {
  re=new Float64Array(FFT_SIZE);im=new Float64Array(FFT_SIZE);
  for(let i=0;i<samples.length;i++)re[i]=samples[i]*(.5-.5*Math.cos(2*Math.PI*i/samples.length));
  fft(re,im);
 }
 return Float32Array.from({length:HOP+1},(_,i)=>re[i]**2+im[i]**2);
}
export function buildProfile(frames,start,end,sampleRate,deviceId){
 const selected=frames.filter(f=>f.time>=start&&f.time<end&&f.power?.length===HOP+1);
 if(selected.length<50||!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>192000)return null;
 // Median per bin is resistant to occasional transient sounds.
 const power=Array.from({length:HOP+1},(_,i)=>{const v=selected.map(f=>f.power[i]).sort((a,b)=>a-b);return v[Math.floor(v.length/2)];});
 const profile={version:1,sampleRate,deviceId:typeof deviceId==="string"?deviceId:null,power};
 return validProfile(profile)?profile:null;
}
export function validProfile(p){
 return p?.version===1&&Number.isFinite(p.sampleRate)&&p.sampleRate>=8000&&p.sampleRate<=192000&&(p.deviceId===null||(typeof p.deviceId==="string"&&p.deviceId.length<=1024))&&Array.isArray(p.power)&&p.power.length===HOP+1&&p.power.every(v=>Number.isFinite(v)&&v>=0&&v<=FFT_SIZE**2)&&p.power.some(v=>v>0);
}
export function gentleGain(signalPower,backgroundPower){
 if(!(signalPower>0)||!(backgroundPower>0))return 1;
 // Conservative subtraction: preserve at least half amplitude in every bin.
 return Math.max(MIN_GAIN,Math.sqrt(Math.max(0,1-.5*backgroundPower/signalPower)));
}
/** Process a mono Float32Array offline; caller must explicitly opt in and
 * verify that the actual capture device and sample rate match the profile.
 * Returns a distinct buffer, including when bypassed. No normalization.
 */
export function enhanceMono(samples,{enabled=false,profile=null,sampleRate,deviceId=null}={}){
 if(!enabled||!validProfile(profile)||!deviceId||profile.deviceId!==deviceId||profile.sampleRate!==sampleRate)return new Float32Array(samples);
 const output=new Float32Array(samples.length),weights=new Float32Array(samples.length);
 const prior=new Float64Array(HOP+1).fill(1);
 for(let offset=-HOP;offset<samples.length;offset+=HOP){
  const {re,im}=spectrum(samples,offset);
  for(let k=0;k<=HOP;k++){
   const gain=gentleGain(re[k]**2+im[k]**2,profile.power[k]);
   const smooth=.35*prior[k]+.65*gain;prior[k]=smooth;
   re[k]*=smooth;im[k]*=smooth;
   if(k>0&&k<HOP){re[FFT_SIZE-k]*=smooth;im[FFT_SIZE-k]*=smooth;}
  }
  fft(re,im,true);
  for(let i=0;i<FFT_SIZE;i++){const at=offset+i;if(at>=0&&at<samples.length){output[at]+=re[i]*window[i];weights[at]+=window[i]**2;}}
 }
 for(let i=0;i<output.length;i++)output[i]=Math.max(-1,Math.min(1,weights[i]>0?output[i]/weights[i]:samples[i]));
 return output;
}
