import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
test("recording requires explicit action and starts disabled until storage check",()=>{const h=read("record.html"),s=read("src/record-page.js");assert.match(h,/id="record-start"[^>]*aria-disabled="true"/);assert.match(s,/await db.probe\(\)/);assert.match(s,/start.addEventListener\("click"/);assert.match(h,/id="record-status" role="status"/);assert.match(h,/href="recordings.html"/);});
test("completed audio remains accessible after navigation",()=>{assert.match(read("recordings.html"),/src\/library-page.js/);assert.match(read("src/library-page.js"),/await db.list\(\)/);assert.match(read("src/library-page.js"),/buildOriginalWav/);});

test("Pause and Resume share one stable button; redundant home link removed",()=>{const h=read("record.html"),s=read("src/record-page.js");assert.match(h,/id="record-pause"/);assert.doesNotMatch(h,/id="record-resume"|>Back to home</);assert.match(s,/pause.textContent=.*"Resume":"Pause"/);assert.match(s,/transition\("pause",pause\)/);assert.match(s,/transition\("resume",pause\)/);});

test("committed stop exposes save and backup options without redundant confirmation banner",()=>{const h=read("record.html"),s=read("src/record-page.js");assert.doesNotMatch(h+s,/record-save-confirmation|Recording saved in this browser/);assert.match(s,/const m=await recorder.stop\(\);[^\n]*if\(m.frames\)\{\$\("record-backup-reminder"\).hidden=false;deviceSave.show\(m\)/);assert.match(s,/clearSaveOptions\(\);[^\n]*busy=true/);});

test("record page sends review to library and blocks library navigation during capture",()=>{const h=read("record.html"),s=read("src/record-page.js");assert.doesNotMatch(h,/id="record-cancel"|id="record-review"/);assert.match(h,/id="record-library"[^>]*href="recordings.html"/);assert.match(s,/enabled\(library,!active&&!busy\)/);assert.doesNotMatch(s,/buildOriginalWav|clearReview/);});

test("quick playback has separate stable control without inline review",()=>{const h=read("record.html"),s=read("src/record-page.js");assert.match(h,/id="record-playback"[^>]*aria-disabled="true">Playback/);assert.match(h,/media-src blob:/);assert.match(s,/playback.setAllowed\(!active&&!busy&&!closed\)/);assert.match(s,/void playback.prepare\(db\)/);});

test("live recording meter is independent of storage commits",()=>{const p=read("src/record-page.js"),r=read("src/pcm-recorder.js"),w=read("src/pcm-capture-worklet.js");assert.match(p,/onLevel:peak=>/);assert.match(r,/m.type==="level"/);assert.match(w,/Math.round\(sampleRate\/20\)/);assert.doesNotMatch(p,/recordingDuration\(p.manifest\);meter\(p.peak\)/);});

test("recording playback UI uses current versioned dependency and renders progress",()=>{const p=read("src/record-page.js");assert.match(p,/last-playback\.js\?v=2/);assert.match(p,/onState:showPlaybackState/);assert.match(p,/saved.textContent=playbackTime\(seconds\);meter\(peak\)/);assert.match(p,/indicator.textContent="Playback"/);});

test("record entry and direct record page route missing ambient samples through Getting Started",()=>{const s=read("src/record-page.js"),e=read("src/record-entry.js"),p=read("src/pcm-recorder.js");assert.match(s,/await recordingReadiness\(db\)/);assert.match(s,/window.location.replace\("help.html\?ambient=required"\)/);assert.match(s,/requireAmbient:true/);assert.match(p,/if\(requireAmbient\)/);assert.match(e,/recordingReadiness/);assert.match(e,/link.removeAttribute\("href"\)/);});


test("recording automatically prepares the WAV and exposes only the save action",()=>{
 const html=read("record.html"),page=read("src/record-page.js"),save=read("src/device-save.js");
 assert.doesNotMatch(html,/device-save-prepare|>Prepare WAV</);
 assert.doesNotMatch(page,/device-save-prepare/);
 assert.match(html,/id="device-save-link"[^>]*hidden>Save WAV/);
 assert.match(save,/void folderSaver\.load\(\)\.then\(\(\)=>\{if\(v===version\)void preparePart\(\);\}\)/);
 assert.match(save,/select\.addEventListener\("change",\(\)=>\{if\(!saving\)void preparePart\(\);\}\)/);
});
