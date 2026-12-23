// Advisory browser quota, not physical free disk. Unknown must not be interpreted as zero.
export function storageRisk(available,rate=48000){
 if(!Number.isFinite(available)||available<0)return "unknown";
 if(!Number.isFinite(rate)||rate<8000||rate>192000)rate=48000;
 if(available<Math.max(1024*1024,rate*2*10))return "critical";
 if(available<Math.max(16*1024*1024,rate*2*120))return "low";
 return "normal";
}
export function storageRiskMessage(risk){
 return risk==="critical"?"Browser storage is nearly full. Stop and save a copy of your recording to your device.":risk==="low"?"Browser storage is running low. Save copies of your recordings to your device.":"";
}
export async function protectionStatus(storage=globalThis.navigator?.storage){
 try{if(!storage?.persisted)return "unsupported";return await storage.persisted()?"granted":"not-granted";}catch{return "unavailable";}
}
