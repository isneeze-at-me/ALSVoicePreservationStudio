import {MAX_CATEGORY_TEXT} from "./categories.js?v=1";
export function createCategoryField(record,{save,drafts=new Map(),doc=document}={}){
 const root=doc.createElement("div");root.className="library-transcription library-categories";
 const label=doc.createElement("label");label.textContent="Categories (comma-separated)";label.htmlFor="categories-"+record.id;
 const preview=doc.createElement("button");preview.type="button";preview.className="library-transcription-preview";preview.setAttribute("aria-label","Edit categories for "+record.title);
 const content=doc.createElement("span");content.id="categories-preview-"+record.id;preview.append(content);preview.setAttribute("aria-describedby",content.id);
 const editor=doc.createElement("div");editor.id="categories-editor-"+record.id;editor.className="library-transcription-editor";preview.setAttribute("aria-controls",editor.id);
 const input=doc.createElement("input");input.type="text";input.id=label.htmlFor;input.maxLength=MAX_CATEGORY_TEXT;input.placeholder="Family, Greetings, Meals";input.setAttribute("aria-label","Categories, separated by commas");
 const controls=doc.createElement("div");controls.className="library-transcription-controls";
 const saveButton=doc.createElement("button");saveButton.type="button";saveButton.className="primary";saveButton.textContent="Save categories";
 const cancel=doc.createElement("button");cancel.type="button";cancel.textContent="Cancel";
 const status=doc.createElement("p");status.className="library-transcription-status";status.setAttribute("role","status");status.setAttribute("aria-atomic","true");
 controls.append(saveButton,cancel);editor.append(input,controls);root.append(label,preview,editor,status);
 let committed=Array.isArray(record.categories)?record.categories.join(", "):"",saving=false;
 function show(){content.textContent=committed||"Click to add categories";preview.hidden=false;editor.hidden=true;preview.setAttribute("aria-expanded","false");}
 function open(focus){input.value=drafts.get(record.id)??committed;drafts.set(record.id,input.value);preview.hidden=true;editor.hidden=false;preview.setAttribute("aria-expanded","true");if(focus)input.focus();}
 preview.addEventListener("click",()=>{status.textContent="";open(true);});
 input.addEventListener("input",()=>drafts.set(record.id,input.value));
 cancel.addEventListener("click",()=>{if(saving)return;drafts.delete(record.id);status.textContent="";show();preview.focus();});
 saveButton.addEventListener("click",async()=>{if(saving)return;saving=true;saveButton.disabled=cancel.disabled=true;input.readOnly=true;
  try{const categories=await save(input.value);committed=categories.join(", ");drafts.delete(record.id);show();status.textContent="Categories saved.";preview.focus();}
  catch(e){status.textContent=e.message||"Categories could not be saved.";}
  finally{saving=false;saveButton.disabled=cancel.disabled=false;input.readOnly=false;}
 });
 input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!saving){e.preventDefault();saveButton.click();}else if(e.key==="Escape"&&!saving){e.preventDefault();cancel.click();}});
 if(drafts.has(record.id))open(false);else show();
 return root;
}
