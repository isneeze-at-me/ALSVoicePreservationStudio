import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {mediaIconFor,installMediaButtonIcons} from "../public/src/media-button-icons.js";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
test("icons match changing playback and pause/resume actions",()=>{
 for(const label of ["Playback","Original Playback","Processed MP3 Playback","Play Test Audio","Play Recording","Resume"])assert.equal(mediaIconFor("playback",label),"play");
 for(const label of ["Stop","Stop Playback"," Stop & Save "])assert.equal(mediaIconFor("playback",label),"stop");
 assert.equal(mediaIconFor("pause-resume","Pause"),"pause");
 assert.equal(mediaIconFor("pause-resume","Resume"),"play");
 assert.equal(mediaIconFor("record","Repeat Ambient Test"),"record");
 assert.equal(mediaIconFor("stop","Finish Test"),"stop");
 assert.equal(mediaIconFor("other","Recordings"),null);
});
test("native icon updates follow the existing label, without replacing button contents or focus",()=>{
 const make=(control,label)=>{
  const button={nodeType:1,dataset:{mediaControl:control},textContent:label,matches:()=>true,closest:()=>button,querySelectorAll:()=>[]};
  return button;
 };
 const playback=make("playback","Playback"),pause=make("pause-resume","Pause");
 const root={nodeType:1,matches:()=>false,closest:()=>null,querySelectorAll:()=>[playback,pause]};
 let notify;class Observer{constructor(cb){notify=cb;}observe(node,options){assert.equal(node,root);assert.equal(options.childList,true);assert.equal(options.subtree,true);}}
 installMediaButtonIcons(root,Observer);
 assert.equal(playback.dataset.mediaIcon,"play");assert.equal(pause.dataset.mediaIcon,"pause");
 playback.textContent="Stop Playback";pause.textContent="Resume";
 notify([{target:playback,addedNodes:[]},{target:pause,addedNodes:[]}]);
 assert.equal(playback.dataset.mediaIcon,"stop");assert.equal(pause.dataset.mediaIcon,"play");
 assert.equal(playback.textContent,"Stop Playback");assert.equal(pause.textContent,"Resume");
 const dynamic=make("playback","Playback");notify([{target:root,addedNodes:[dynamic]}]);assert.equal(dynamic.dataset.mediaIcon,"play");
 dynamic.textContent="Stop Playback";notify([{target:{nodeType:3,parentElement:dynamic},addedNodes:[]}]);assert.equal(dynamic.dataset.mediaIcon,"stop");
});
test("all direct audio media buttons are marked, including tests, filters and recovery",()=>{
 const pages={
  "record.html":["record-start","record-pause","record-stop","record-playback"],
  "guide-step-4-ambient.html":["quality-start","quality-stop","quality-play","quality-repeat"],
  "guide-step-4-level.html":["quality-start","quality-stop","quality-done","quality-play","quality-repeat"],
  "post-processing.html":["processing-start-ambient","processing-repeat-ambient","processing-original","processing-enhanced"],
  "recovery.html":["recovery-play"],"wav-diagnostics.html":["wav-play"]
 };
 for(const [page,ids] of Object.entries(pages)){
  const html=read(page);for(const id of ids)assert.match(html,new RegExp('<button[^>]*id="'+id+'"[^>]*data-media-control="[^"]+"[^>]*data-media-icon="[^"]+"'));
  assert.match(html,/main\.js\?v=media-icons-1/);assert.match(html,/styles\.css\?v=(?:media-icons-1|filters-back-1)/);
 }
 assert.match(read("src/library-page.js"),/play.dataset.mediaControl="playback"/);
 assert.match(read("src/main.js"),/installMediaButtonIcons\(document.body\)/);
 const css=read("assets/styles.css");for(const icon of ["play","stop","pause","record"])assert.ok(css.includes('data-media-icon="'+icon+'"'));
});
