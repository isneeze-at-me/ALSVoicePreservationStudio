// Match the comma-delimited tag at the caret; exclude tags already selected
// elsewhere in the field. Rank prefix matches first, then by prior use.
export function activeTag(text,caret=text.length){
 const position=Math.min(text.length,Math.max(0,caret));
 const start=position===0?0:text.lastIndexOf(",",position-1)+1;
 const comma=text.indexOf(",",position),end=comma<0?text.length:comma;
 return {start,end,query:text.slice(start,end).trim().toLowerCase()};
}
export function suggestTags(text,caret,previous,limit=6){
 const {start,end,query}=activeTag(text,caret);
 const selected=new Set((text.slice(0,start)+","+text.slice(end)).split(",").map(v=>v.trim().toLowerCase()).filter(Boolean));
 const counts=new Map();
 for(const raw of previous){
  if(typeof raw!=="string")continue;
  const name=raw.trim(),key=name.toLowerCase();
  if(!name||selected.has(key)||!key.includes(query))continue;
  const entry=counts.get(key);
  if(entry)entry.count++;else counts.set(key,{name,key,count:1});
 }
 return [...counts.values()].sort((a,b)=>Number(b.key.startsWith(query))-Number(a.key.startsWith(query))||b.count-a.count||a.name.localeCompare(b.name)).slice(0,limit).map(x=>x.name);
}
export function insertSuggestedTag(text,caret,tag){
 const {start,end}=activeTag(text,caret);
 const prefix=start?text.slice(0,start)+" ":"";
 // Keep the other tags and insert a comma for fast entry of the next tag.
 if(end===text.length){const value=prefix+tag+", ";return {value,caret:value.length};}
 const value=prefix+tag+text.slice(end);
 return {value,caret:prefix.length+tag.length};
}
