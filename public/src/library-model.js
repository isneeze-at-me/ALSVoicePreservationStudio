/** Pure view model: all totals derive from committed sample counts. */
export const savedRecordings=items=>items.filter(m=>["completed","interrupted"].includes(m.status));
export const durationSeconds=m=>Number.isFinite(m.frames)&&m.frames>=0&&Number.isFinite(m.sampleRate)&&m.sampleRate>0?m.frames/m.sampleRate:0;
export function libraryTotals(items){
 return savedRecordings(items).reduce((a,m)=>{a.count++;a.seconds+=durationSeconds(m);a.bytes+=Number.isFinite(m.bytes)&&m.bytes>=0?m.bytes:0;if(m.approved===true){a.approvedCount++;a.approvedSeconds+=durationSeconds(m);}return a;},{count:0,seconds:0,bytes:0,approvedCount:0,approvedSeconds:0});
}
export function sortedRecordings(items,sort="newest",filter="all"){
 const rows=savedRecordings(items).filter(m=>filter==="all"||(filter==="approved"?m.approved===true:m.approved!==true));
 const newest=(a,b)=>b.createdAt-a.createdAt||String(a.id).localeCompare(String(b.id));
 const compare={newest,oldest:(a,b)=>-newest(a,b),name:(a,b)=>String(a.title).localeCompare(String(b.title)),duration:(a,b)=>durationSeconds(b)-durationSeconds(a),approval:(a,b)=>Number(b.approved===true)-Number(a.approved===true)};
 return rows.sort((a,b)=>(compare[sort]||newest)(a,b)||newest(a,b));
}
export function formatBytes(n){if(n<1024)return n+" B";if(n<1048576)return (n/1024).toFixed(1)+" KiB";if(n<1073741824)return (n/1048576).toFixed(1)+" MiB";return (n/1073741824).toFixed(2)+" GiB";}
