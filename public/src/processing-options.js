/** Conservative studio heuristics, not ElevenLabs' published algorithms.
 * Recommendations are preferences for future derivative processing, not
 * a claim that audio has been enhanced. Never change originals.
 */
export const OPTIONS=[
 {key:"edgeTrim",label:"Trim Beginning and Ending Silence",description:"Keep up to one second of silence at each end without changing pauses within speech."},
 {key:"normalize",label:"Adjust Volume",description:"Bring the recording to a consistent listening level."},
 {key:"noise",label:"Gentle Noise Reduction",description:"Reduce steady background sound while preserving the voice."},
 {key:"silence",label:"Shorten Long Silences",description:"Shorten extended gaps while retaining natural pauses."},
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
 // Quiet audio is not a reliable noise detector for weak speech. Do not
 // recommend removal without a verified noise-only sample.
 const noise=off("Listen for steady background noise; analysis alone cannot reliably separate it from quiet speech.");
 // Digital-zero gaps are strong evidence of silence, not merely low speech.
 const silence=(a.longestInternalDigitalSilence??a.longestDigitalSilence)>=5?on("An extended digital-silence gap was detected."):off("Preserve natural pauses and quiet speech.");
 // Keep compression opt-in: level spread can reflect natural emphasis.
 const compression=off(a.activePeakSpread>=18?"Large level differences detected. Compare by ear before enabling.":"Preserve natural vocal dynamics.");
 return {edgeTrim,normalize,noise,silence,compression};
}
