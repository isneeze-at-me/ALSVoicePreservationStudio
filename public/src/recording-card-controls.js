// A native browser picker is the closest web equivalent to opening Explorer.
// Start in the actual verified file's directory, not a guessed local path.
export function savedFileLocation(copy){
 const files=Array.isArray(copy?.files)?copy.files:[];
 for(let i=files.length-1;i>=0;i--)if(files[i].folder||files[i].handle)return files[i].folder||files[i].handle;
 return null;
}
export function canBrowseSavedLocation(copy,env=globalThis){
 return Boolean(savedFileLocation(copy)&&(typeof env.showOpenFilePicker==="function"||typeof env.showDirectoryPicker==="function"));
}
export async function browseSavedLocation(copy,env=globalThis){
 const startIn=savedFileLocation(copy);
 if(!startIn)return "unavailable";
 try{
  // Do not read the selected file, request write permission, or replace the
  // authorized save folder. The user can simply browse and close the dialog.
  if(typeof env.showOpenFilePicker==="function")await env.showOpenFilePicker({id:"alsvoice-browse-saved",startIn,multiple:false});
  else if(typeof env.showDirectoryPicker==="function")await env.showDirectoryPicker({id:"alsvoice-browse-saved",startIn,mode:"read"});
  else return "unavailable";
  return "closed";
 }catch(e){if(e?.name==="AbortError")return "closed";throw e;}
}
export function createFilenameEditor(record,{save,onError=()=>{},canEdit=()=>true,document:doc=globalThis.document}){
 const row=doc.createElement("div"),heading=doc.createElement("h2"),input=doc.createElement("input"),edit=doc.createElement("button");
 row.className="library-name-row";heading.textContent=record.title;
 input.type="text";input.maxLength=160;input.hidden=true;input.setAttribute("aria-label","File name");input.value=record.title;
 edit.type="button";edit.textContent="Edit";edit.setAttribute("aria-label","Edit file name");
 let editing=false,pending=false;
 function mode(value){
  editing=value;heading.hidden=value;input.hidden=!value;edit.textContent=value?"Save":"Edit";edit.setAttribute("aria-label",value?"Save file name":"Edit file name");
 }
 async function activate(){
  if(pending||!canEdit())return;
  if(!editing){input.value=record.title;mode(true);input.focus();input.select();return;}
  const value=input.value.trim();
  if(!value){onError(Error("Enter a file name."));input.focus();return;}
  pending=true;input.disabled=edit.disabled=true;
  try{heading.textContent=await save(value);input.value=heading.textContent;mode(false);edit.focus();}
  catch(e){onError(e);input.focus();}
  finally{pending=false;input.disabled=edit.disabled=false;if(editing)input.focus();else edit.focus();}
 }
 edit.addEventListener("click",()=>void activate());
 input.addEventListener("keydown",e=>{
  if(pending)return;
  if(e.key==="Enter"){e.preventDefault();void activate();}
  else if(e.key==="Escape"){e.preventDefault();mode(false);edit.focus();}
 });
 row.append(heading,input,edit);
 return {row,heading,input,edit};
}
