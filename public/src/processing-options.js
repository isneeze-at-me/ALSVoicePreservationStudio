/** Conservative studio heuristics, not ElevenLabs' published algorithms.
 * Recommendations are preferences for future derivative processing, not
 * a claim that audio has been enhanced. Never change originals.
 */
export const OPTIONS=[
 {key:"edgeTrim",label:"Trim Beginning and Ending Silence",description:"Keep up to one second of silence at each end without changing pauses within speech."},
 {key:"normalize",label:"Adjust Volume",description:"Bring the recording to a consistent listening level."},
 {key:"noise",label:"Gentle Noise Reduction",description:"Make background sounds quieter so your voice is easier to hear."},
 {key:"compression",label:"Even Out Volume",description:"Reduce large volume differences without flattening natural expression."}
];
export function recommendProcessing(a){
 const off=(reason)=>({on:false,reason});
 const on=(reason)=>({on:true,reason});
 const trim=a?.edgeTrim,rate=trim?.sampleRate,leading=trim?.leadingSilenceFrames/rate,trailing=trim?.trailingSilenceFrames/rate;
 const edgeTrim=Number.isFinite(leading)&&Number.isFinite(trailing)&&(leading>1||trailing>1)?on("Detected "+leading.toFixed(1)+" seconds at the beginning and "+trailing.toFixed(1)+" seconds at the end."):off("No reliably detected edge silence longer than one second.");
 const usable=a&&a.zeroPercent<100&&a.activeSeconds>=.5&&Number.isFinite(a.activeRmsDb)&&Number.isFinite(a.peakDb);
 if(!usable)return {...Object.fromEntries(OPTIONS.map(o=>[o.key,off("Not enough measurable audio. Listen before processing.")])),edgeTrim};
 const gain=Math.min(18,-6-a.peakDb,-20.5-a.activeRmsDb);
 const normalize=a.clippedSamples>0?off("Possible clipping: listen first. Gain cannot repair distortion."):gain>=2&&a.activeRmsDb< -23?on("Recording is quiet and has peak headroom."):a.peakDb> -3||a.activeRmsDb> -18?on("Reduce excessive recording levels."):off("Current levels do not need adjustment.");
 // Require a matched ambient sample AND a successful trial on the actual file.
 const checked=a.noiseAssessment;
 const noise=checked?.recommended===true?on(checked.reason):off(checked?.reason||"Background noise hasn’t been checked against the ambient sound test.");
 // Keep compression opt-in: level spread can reflect natural emphasis.
 const compression=off(a.activePeakSpread>=18?"Large level differences detected. Compare by ear before enabling.":"Preserve natural vocal dynamics.");
 return {edgeTrim,normalize,noise,compression};
}

// Explain the actual automatic recommendations without describing the DSP
// or implying that a user's manual choices were selected automatically.
export function explainFilterSelection(a,recommendations,choices){
 const heading="Recommended filters";
 if(!a)return {heading:"Your saved filters",text:"These are the filters saved for this recording. Listen to both versions to decide which sounds best."};
 const sentences=[];
 const trim=a.edgeTrim;
 const leading=trim?.leadingSilenceFrames/trim?.sampleRate>1,trailing=trim?.trailingSilenceFrames/trim?.sampleRate>1;
 const quietTime=leading&&trailing?"before and after you speak":leading?"before you start speaking":trailing?"after you finish speaking":"at the beginning or end";
 const explain=(key,on,off)=>{if(recommendations[key]?.on)sentences.push(choices[key]?on:off);};
 explain("edgeTrim","There’s extra quiet time "+quietTime+", so Trim Beginning and Ending Silence is turned on.","There’s extra quiet time "+quietTime+", so I recommend Trim Beginning and Ending Silence.");
 const loud=a.peakDb> -3||a.activeRmsDb> -18;
 const volumeReason=loud?"The recording is a little too loud":"The recording is a little quiet";
 explain("normalize",volumeReason+", so Adjust Volume is turned on.",volumeReason+", so I recommend Adjust Volume.");
 explain("noise","I found steady background sound. A quick check suggests Gentle Noise Reduction will help keep the focus on your voice, so it’s turned on.","I recommend Gentle Noise Reduction to soften background sounds.");
 explain("compression","Even Out Volume is turned on to make loud and quiet parts more consistent.","I recommend Even Out Volume to make loud and quiet parts more consistent.");
 if(!sentences.length){
  if(a.zeroPercent===100)sentences.push("I couldn’t hear any sound in this recording, so no filters were chosen. Check the microphone and try listening.");
  else if(a.typicalPeakDb===null||a.activeSeconds<.5)sentences.push("There isn’t enough clear sound to tell which filters would help, so I’ve left them off.");
  else if(a.clippedSamples>0)sentences.push("Some parts may sound distorted. I’ve left the filters off because they can’t fix that.");
  else sentences.push("Your recording sounds fine as it is, so no filters were chosen.");
 }else if(a.clippedSamples>0)sentences.push("Some loud parts may sound distorted, so listen carefully.");
 if(OPTIONS.some(option=>Boolean(choices[option.key])!==Boolean(recommendations[option.key]?.on)))sentences.push("Your filter settings below include your own changes.");
 sentences.push("Listen to the original and processed versions to see which sounds best to you.");
 return {heading,text:sentences.join(" ")};
}
