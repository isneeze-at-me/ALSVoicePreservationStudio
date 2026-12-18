import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
test("each library card has dedicated playback and save controls and compact inline meter",()=>{const h=read("recordings.html"),s=read("src/library-page.js");assert.doesNotMatch(h,/id="library-review"/);assert.match(s,/button\("Playback"/);assert.match(s,/button\("Save"/);assert.doesNotMatch(s,/button\("Download"/);assert.match(s,/actions,player.row,formats/);assert.match(s,/card.play.textContent="Stop Playback"/);assert.match(s,/active.row.hidden=true/);assert.match(s,/playbackTime\(offset\+audio.currentTime\)/);assert.match(s,/playbackPeak\(envelope,audio.currentTime\)/);});

test("save format chooser exposes original WAV and disabled future MP3",()=>{const s=read("src/library-page.js");assert.match(s,/wav.textContent="Original WAV"/);assert.match(s,/button\("Post-processed MP3"/);assert.match(s,/mp3.disabled=true/);assert.match(s,/download.setAttribute\("aria-expanded","true"\)/);assert.match(s,/formats.append\(wav,mp3,note,partBox\)/);});

test("Edit navigates to selected recording post-processing page; approval removed",()=>{const s=read("src/library-page.js"),h=read("post-processing.html"),p=read("src/post-processing-page.js");assert.match(s,/button\("Edit"/);assert.match(s,/post-processing.html#id=/);assert.match(s,/actions.append\(play,download,editAudio,remove\)/);assert.doesNotMatch(h,/id="processing-approve"|Approve Recording/);assert.match(p,/db.updateRecording/);});

test("rename is on Edit page and deletion confirmation is compact and card-local",()=>{const s=read("src/library-page.js"),h=read("recordings.html"),p=read("src/post-processing-page.js");assert.doesNotMatch(s,/button\("Rename"/);assert.doesNotMatch(h,/id="library-delete"|id="library-edit"/);assert.match(s,/confirmRow.className="library-download-options library-inline-delete"/);assert.match(s,/deletePanel!==confirmRow/);assert.match(s,/db.deleteRecording\(m.id\)/);assert.match(s,/formats,confirmRow\)/);assert.match(p,/db.updateRecording\(record.id,\{title\}\)/);});

test("library and edit headings render two status pills without approval",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js"),s=read("src/library-page.js"),css=read("assets/styles.css");assert.match(h,/id="processing-status-row" class="recording-status-row"/);assert.match(p,/renderStatusRow\(\$\("processing-status-row"\),record\)/);assert.match(s,/renderStatusRow\(tag,m\)/);assert.match(css,/\.recording-status-pill\s*\{[^}]*border-radius:999px/);assert.doesNotMatch(read("recordings.html"),/Approved|Not approved/);});

test("inline title editor toggles the same button and removes separate rename form",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js");assert.doesNotMatch(h,/class="processing-rename"|>Save Name</);assert.match(p,/saveName.textContent=editingName\?"Save":"Edit"/);assert.match(p,/name.hidden=!editingName/);assert.match(p,/processing-name"\).hidden=editingName/);assert.match(p,/editingName=false;status.textContent="Recording renamed."/);});

test("processing automatically analyzes loaded recording without an analysis button",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js");assert.doesNotMatch(h,/id="analysis-run"|>Analyze Recording</);assert.match(p,/status.textContent="Recording ready for review.";void analyzeOnLoad\(\)/);assert.match(p,/async function analyzeOnLoad\(\)/);assert.match(p,/await analyzeRecording\(db,record.id/);assert.match(p,/analysisJob\?\.abort\(\)/);assert.match(p,/This recording contains no audio to analyze/);assert.match(p,/void load\(\);\s*$/);});

test("automatic analysis uses a changing heading and real progress",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js");assert.match(h,/id="analysis-heading"[^>]*>Inspecting Audio File<\/h3>/);assert.match(p,/analysisHeading.textContent="Audio File Inspection Completed"/);assert.match(p,/analysisHeading.textContent="Audio File Analysis Unavailable"/);assert.match(p,/progress.value=Math.round\(p\*100\)/);});

test("missing ambient sample gates analysis and uses the existing in-page sound test",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js"),g=read("src/comfort-guide.js");assert.match(h,/id="processing-start-ambient"[^>]*>Start Ambient Sound Test/);assert.match(h,/id="processing-ambient-test"[^>]*hidden/);assert.match(h,/id="analysis-results" hidden/);assert.match(p,/if\(!ambientAvailable\)\{showAmbientRequired\(\);return;\}/);assert.match(p,/Audio File Inspection Incomplete/);assert.match(p,/ambientPanel.addEventListener\("ambient-test-complete"/);assert.match(g,/navigator.mediaDevices.getUserMedia/);assert.match(g,/embedded.dispatchEvent\(new Event\("ambient-test-complete"\)\)/);});

test("inspection cannot complete with a saved but incompatible ambient sample",()=>{const p=read("src/post-processing-page.js");assert.match(p,/ambientProfile=inspectionAmbientProfile\(sample,m\)/);assert.match(p,/ambientAvailable=Boolean\(ambientProfile\)/);assert.match(p,/setAmbientReadiness\(sample,record\);if\(!ambientAvailable\)/);assert.match(p,/setAmbientReadiness\(await db.getAmbientSample\(\),record\)/);});


test("save prepares original automatically and uses one location-aware save action",()=>{
 const s=read("src/library-page.js");
 assert.match(s,/download.setAttribute\("aria-expanded","true"\);void prepareDownload\(m,wav,partBox\)/);
 assert.match(s,/await saveToDevice\(folderSaver,preparedWav,preparedName\)/);
 assert.doesNotMatch(s,/Choose Location & Verify/);
 for(const page of ["record.html","backup.html","recovery.html"])assert.doesNotMatch(read(page),/Choose Location &amp; Verify/);
});
