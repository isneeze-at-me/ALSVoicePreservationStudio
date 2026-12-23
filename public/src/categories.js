export const MAX_CATEGORY_TEXT=4096;
export function normalizeCategories(values){
 if(!Array.isArray(values)||values.some(v=>typeof v!=="string"||/[,\u0000-\u001f\u007f]/u.test(v)))throw Error("Enter categories separated by commas.");
 if(values.join(", ").length>MAX_CATEGORY_TEXT)throw Error("Categories must be up to "+MAX_CATEGORY_TEXT+" characters.");
 const seen=new Set(),result=[];
 for(const value of values){const name=value.trim(),key=name.toLowerCase();if(name&&!seen.has(key)){seen.add(key);result.push(name);}}
 return result;
}
export function parseCategories(text){
 if(typeof text!=="string"||text.length>MAX_CATEGORY_TEXT)throw Error("Categories must be up to "+MAX_CATEGORY_TEXT+" characters.");
 return normalizeCategories(text.split(","));
}
