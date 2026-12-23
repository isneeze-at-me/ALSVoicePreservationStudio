import {PERFORMANCE_KEY} from "./device-performance.js?v=1";
export const WHISPER_RUNTIME="https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/";
const revisions={tiny:"5332fcc35e32a33b86612b9a57a89be7906102b1",base:"64da57285918e20ea79ea5c88eed7197933abaa8",small:"2d67713f236afa48a18992566e7647f6ca848e13"};
export function whisperCandidates(storage){
 let recommended;
 try{recommended=JSON.parse(storage?.getItem(PERFORMANCE_KEY)||"null");}catch{}
 const model=Object.hasOwn(revisions,recommended?.model)?recommended.model:"tiny";
 const backend=recommended?.backend==="webgpu"?"webgpu":"wasm";
 const choices=[{model,backend}];
 if(backend==="webgpu"&&model!=="small")choices.push({model,backend:"wasm"});
 if(model==="small")choices.push({model:"base",backend:"wasm"});
 if(model!=="tiny"||backend==="webgpu")choices.push({model:"tiny",backend:"wasm"});
 return choices.map(c=>({...c,repo:"Xenova/whisper-"+c.model,revision:revisions[c.model]}));
}
