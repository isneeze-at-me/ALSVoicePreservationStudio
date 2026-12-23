import {WHISPER_RUNTIME} from "./whisper-models.js?v=1";
import {resample16k} from "./whisper-audio.js?v=1";
let transcriber=null;
const report=(stage,detail={})=>postMessage({type:"progress",stage,...detail});
async function load(candidates){
 const {pipeline,env}=await import(WHISPER_RUNTIME+"transformers.min.js");
 env.allowLocalModels=false;env.allowRemoteModels=true;env.useBrowserCache=true;
 env.backends.onnx.wasm.wasmPaths=WHISPER_RUNTIME;
 env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;
 let lastError;
 for(const candidate of candidates){
  try{
   report("loading",{model:candidate.model});
   transcriber=await pipeline("automatic-speech-recognition",candidate.repo,{revision:candidate.revision,device:candidate.backend,dtype:"q8",progress_callback:p=>{
    if(p.status==="progress")report("download",{model:candidate.model,progress:Number.isFinite(p.progress)?Math.round(p.progress):null});
   }});
   report("ready",{model:candidate.model});return candidate;
  }catch(error){lastError=error;try{await transcriber?.dispose?.();}catch{}transcriber=null;}
 }
 throw lastError||Error("Whisper is unavailable.");
}
self.onmessage=async({data})=>{
 try{
  if(data.type==="initialize"){const candidate=await load(data.candidates);postMessage({type:"result",candidate});return;}
  if(data.type!=="audio"||!transcriber)throw Error("Whisper is not ready.");
  const audio=resample16k(new Int16Array(data.pcm),data.sampleRate);
  // Whisper expects 16 kHz mono float samples; all inference is in this worker.
  const output=await transcriber(audio,{chunk_length_s:30,stride_length_s:5,task:"transcribe",return_timestamps:false});
  postMessage({type:"result",text:typeof output.text==="string"?output.text.trim():""});
 }catch(error){postMessage({type:"error",message:String(error?.message||"Unknown transcription failure").slice(0,300)});}
};
