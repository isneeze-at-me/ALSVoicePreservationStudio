/** Conservative studio heuristics, not ElevenLabs' published algorithms.
 * Recommendations are preferences for future derivative processing, not
 * a claim that audio has been enhanced. Never change originals.
 */
export const OPTIONS=[
 {key:"edgeTrim",label:"Trim Beginning and Ending Silence",description:"Leave up to one second of quiet at the start and end, and keep your natural pauses while speaking."},
 {key:"normalize",label:"Adjust Volume",description:"Turn your voice up or down so it is comfortable to listen to."},
 {key:"noise",label:"Gentle Noise Reduction",description:"Make background sounds quieter so your voice is easier to hear."},
 {key:"compression",label:"Even Out Volume",description:"Turn down the louder parts of your voice so the quieter parts are easier to hear."}
];
export function recommendProcessing(a){
 const off=(reason)=>({on:false,reason});
 const on=(reason)=>({on:true,reason});
 const trim=a?.edgeTrim,rate=trim?.sampleRate,leading=trim?.leadingSilenceFrames/rate,trailing=trim?.trailingSilenceFrames/rate;
 const checked=a?.voiceAssessment;
 const fromTrial=(entry)=>entry.recommended?on(entry.reason):off(entry.reason);
 const edgeTrim=checked?.edgeTrim?fromTrial(checked.edgeTrim):Number.isFinite(leading)&&Number.isFinite(trailing)&&(leading>1||trailing>1)?on("There’s extra quiet time before or after you speak."):off("There’s no extra quiet time that needs trimming.");
 const usable=a&&a.zeroPercent<100&&a.activeSeconds>=.5&&Number.isFinite(a.activeRmsDb)&&Number.isFinite(a.peakDb);
 if(!usable&&!checked)return {...Object.fromEntries(OPTIONS.map(o=>[o.key,off("There isn’t enough clear sound to tell if this filter would help.")])),edgeTrim};
 const gain=Math.min(18,-6-a.peakDb,-20.5-a.activeRmsDb);
 const normalize=checked?.normalize?fromTrial(checked.normalize):a.clippedSamples>0?off("Some loud parts may sound distorted. Changing the volume won’t fix that."):gain>=2&&a.activeRmsDb< -23?on("Your voice is a little quiet. Turning it up may help."):a.peakDb> -3||a.activeRmsDb> -18?on("Your recording is a little loud. Turning it down may help."):off("Your voice is already at a comfortable volume.");
 // Require a matched ambient sample AND a successful trial on the actual file.
 const noiseCheck=a.noiseAssessment;
 const noise=noiseCheck?.recommended===true?on(noiseCheck.reason):off(noiseCheck?.reason||"Background noise hasn’t been checked against the ambient sound test.");
 // Compression is recommended only if a trial reduced sustained volume differences.
 const compression=checked?.compression?fromTrial(checked.compression):off("This recording hasn’t been checked for uneven volume. Repeat the ambient sound test to check it.");
 return {edgeTrim,normalize,noise,compression};
}

// Explain the actual automatic recommendations without describing the DSP
// or implying that a user's manual choices were selected automatically.
const checkedGain=a=>a?.voiceAssessment?.normalize?.gainDb;
export function explainFilterSelection(a,recommendations,choices){
 const heading="Recommended filters";
 if(!a)return {heading:"Your saved filters",text:"These are the filters saved for this recording. Listen to both versions to decide which sounds best."};
 const sentences=[];
 const trim=a.edgeTrim;
 const leading=trim?.leadingSilenceFrames/trim?.sampleRate>1,trailing=trim?.trailingSilenceFrames/trim?.sampleRate>1;
 const quietTime=leading&&trailing?"before and after you speak":leading?"before you start speaking":trailing?"after you finish speaking":"at the beginning or end";
 const explain=(key,on,off)=>{if(recommendations[key]?.on)sentences.push(choices[key]?on:off);};
 explain("edgeTrim","There’s extra quiet time "+quietTime+", so Trim Beginning and Ending Silence is turned on.","There’s extra quiet time "+quietTime+", so I recommend Trim Beginning and Ending Silence.");
 const loud=Number.isFinite(checkedGain(a))?checkedGain(a)<0:a.peakDb> -3||a.activeRmsDb> -18;
 const volumeReason=loud?"The recording is a little too loud":"The recording is a little quiet";
 explain("normalize",volumeReason+", so Adjust Volume is turned on.",volumeReason+", so I recommend Adjust Volume.");
 explain("noise","I found steady background sound. A quick check suggests Gentle Noise Reduction will help keep the focus on your voice, so it’s turned on.","I recommend Gentle Noise Reduction to soften background sounds.");
 explain("compression","Some parts of your voice are much louder than others, so Even Out Volume is turned on to make listening easier.","I recommend Even Out Volume to make loud and quiet parts more consistent.");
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
