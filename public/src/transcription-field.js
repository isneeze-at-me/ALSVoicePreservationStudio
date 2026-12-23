import {MAX_TRANSCRIPTION_LENGTH,needsTranscription} from "./recording-storage.js?v=whisper-backfill-1";

// Text is always rendered as text, never HTML. A draft is local to the page;
// the committed value is the same recording metadata field Whisper uses.
export function createTranscriptionField(record,{save,retry,drafts=new Map(),doc=document}={}){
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
 const retryButton=doc.createElement("button");retryButton.type="button";retryButton.textContent="Retry transcription";retryButton.hidden=true;
 if(retry){root.append(retryButton);retryButton.addEventListener("click",async()=>{try{await retry();}catch{status.textContent="Could not retry. Please try again.";}});}
 let phase=needsTranscription(record)?"pending":record.transcriptionState;
 let progressMessage="",progressStage="";
 function setStatus(message,blinking=false){
  status.className="library-transcription-status"+(blinking?" is-transcribing":"");
  if(status.textContent!==message)status.textContent=message;
 }
 function showStatus(){
  retryButton.hidden=phase!=="failed";
  const blinking=phase==="pending"&&progressStage==="transcribing";
  setStatus(blinking?"Transcribing audio...":phase==="pending"?progressMessage||"Waiting for local transcription…":phase==="failed"?"Automatic transcription unavailable. Retry or enter text manually.":phase==="complete"&&!committed?"No speech recognized. You can enter text manually.":"",blinking);
 }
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
 preview.addEventListener("click",()=>{showStatus();open(true);});
 input.addEventListener("input",()=>drafts.set(record.id,input.value));
 cancel.addEventListener("click",()=>{if(saving)return;drafts.delete(record.id);showStatus();showPreview();preview.focus();});
 saveButton.addEventListener("click",async()=>{
  if(saving)return;saving=true;saveButton.disabled=true;cancel.disabled=true;input.readOnly=true;setStatus("Saving transcription…");
  try{
   const value=input.value;await save(value);committed=value;phase="manual";retryButton.hidden=true;drafts.delete(record.id);
   showPreview();setStatus("Transcription saved.");preview.focus();
  }catch(e){status.textContent=e.message||"Transcription could not be saved. Try again.";}
  finally{saving=false;saveButton.disabled=false;cancel.disabled=false;input.readOnly=false;}
 });
 root.updateTranscription=updated=>{committed=updated.transcription||"";phase=needsTranscription(updated)?"pending":updated.transcriptionState;if(!drafts.has(record.id))showPreview();if(!saving)showStatus();};
 root.setProgress=(message,stage)=>{progressMessage=message||"";progressStage=stage||"";if(!saving&&phase==="pending")showStatus();};
 if(drafts.has(record.id))open(false);else showPreview();showStatus();
 return root;
}
