// Only explicitly marked media buttons receive an icon. The visible label
// remains unchanged, including for assistive technology and eye-gaze users.
export function mediaIconFor(control,label){
 switch(control){
 case "playback": return /^stop\b/i.test(label.trim())?"stop":/^pause\b/i.test(label.trim())?"pause":"play";
 case "pause-resume": return /^resume\b/i.test(label.trim())?"play":"pause";
 case "record": return "record";
 case "stop": return "stop";
 default: return null;
 }
}
const selector="button[data-media-control]";
export function installMediaButtonIcons(root,Observer=globalThis.MutationObserver){
 const update=button=>{
  const icon=mediaIconFor(button.dataset.mediaControl,button.textContent||"");
  if(icon&&button.dataset.mediaIcon!==icon)button.dataset.mediaIcon=icon;
 };
 const scan=node=>{
  if(node?.nodeType!==1)return;
  if(node.matches(selector))update(node);
  for(const button of node.querySelectorAll(selector))update(button);
 };
 scan(root);
 if(typeof Observer!=="function")return null;
 const observer=new Observer(records=>{
  for(const record of records){
   // textContent writes replace child nodes; characterData catches edits to
   // an existing text node. The marker also works for dynamically made cards.
   const target=record.target.nodeType===1?record.target:record.target.parentElement;
   const button=target?.closest(selector);if(button)update(button);
   for(const added of record.addedNodes||[])scan(added);
  }
 });
 observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["data-media-control"]});
 return observer;
}
