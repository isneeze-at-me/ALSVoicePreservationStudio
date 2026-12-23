import {MAX_TRANSCRIPTION_LENGTH} from "./recording-storage.js?v=transcription-1";

// Text is always rendered as text, never HTML. A draft is local to the page;
// the committed value is the same recording metadata field future STT can use.
export function createTranscriptionField(record,{save,drafts=new Map(),doc=document}={}){
 const root=doc.createElement("div");root.className="library-transcription";
 const label=doc.createElement("label");label.textContent="Transcription";label.htmlFor="transcription-"+record.id;
 const preview=doc.createElement("button");preview.type="button";preview.className="library-transcription-preview";
 preview.setAttribute("aria-label","Edit transcription for "+record.title);
 const content=doc.createElement("span");content.id="transcription-preview-"+record.id;preview.append(content);
 preview.setAttribute("aria-describedby",content.id);
 const editor=doc.createElement("div");editor.className="library-transcription-editor";editor.id="transcription-editor-"+record.id;
 preview.setAttribute("aria-controls",editor.id);
 const input=doc.createElement("textarea");input.id=label.htmlFor;input.rows=4;input.maxLength=MAX_TRANSCRIPTION_LENGTH;
 const controls=doc.createElement("div");controls.className="library-transcription-controls";
 const saveButton=doc.createElement("button");saveButton.type="button";saveButton.className="primary";saveButton.textContent="Save transcription";
 const cancel=doc.createElement("button");cancel.type="button";cancel.textContent="Cancel";
 const status=doc.createElement("p");status.className="library-transcription-status";status.setAttribute("role","status");status.setAttribute("aria-atomic","true");
 controls.append(saveButton,cancel);editor.append(input,controls);root.append(label,preview,editor,status);
 let committed=typeof record.transcription==="string"?record.transcription:"",saving=false;
 function showPreview(){
  content.textContent=committed||"Click to add transcription";
  preview.hidden=false;preview.setAttribute("aria-expanded","false");editor.hidden=true;
 }
 function open(focus){
  input.value=drafts.has(record.id)?drafts.get(record.id):committed;
  drafts.set(record.id,input.value);editor.hidden=false;preview.hidden=true;preview.setAttribute("aria-expanded","true");
  if(focus)input.focus();
 }
 preview.addEventListener("click",()=>{status.textContent="";open(true);});
 input.addEventListener("input",()=>drafts.set(record.id,input.value));
 cancel.addEventListener("click",()=>{if(saving)return;drafts.delete(record.id);status.textContent="";showPreview();preview.focus();});
 saveButton.addEventListener("click",async()=>{
  if(saving)return;saving=true;saveButton.disabled=true;cancel.disabled=true;input.readOnly=true;status.textContent="Saving transcription…";
  try{
   const value=input.value;await save(value);committed=value;drafts.delete(record.id);
   showPreview();status.textContent="Transcription saved.";preview.focus();
  }catch(e){status.textContent=e.message||"Transcription could not be saved. Try again.";}
  finally{saving=false;saveButton.disabled=false;cancel.disabled=false;input.readOnly=false;}
 });
 if(drafts.has(record.id))open(false);else showPreview();
 return root;
}
