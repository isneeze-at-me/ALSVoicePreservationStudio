import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
test("each library card has dedicated playback and save controls and compact inline meter",()=>{const h=read("recordings.html"),s=read("src/library-page.js");assert.doesNotMatch(h,/id="library-review"/);assert.match(s,/button\("Playback"/);assert.match(s,/download.textContent="Save"/);assert.doesNotMatch(s,/button\("Download"/);assert.match(s,/actions,player.row,partBox/);assert.match(s,/card.play.textContent="Stop Playback"/);assert.match(s,/active.row.hidden=true/);assert.match(s,/playbackTime\(offset\+audio.currentTime\)/);assert.match(s,/playbackPeak\(envelope,audio.currentTime\)/);});

test("Save directly prepares only the original WAV, not a format chooser",()=>{const s=read("src/library-page.js");assert.doesNotMatch(s,/Post-processed MP3|prepareMp3|formats\.append|saveProcessedDevice\(/);assert.match(s,/void prepareDownload\(m,download,partBox\)/);assert.match(s,/await folderSaver.ensureFolder\(\)/);assert.match(s,/await buildOriginalWav\(db,m.id/);assert.match(s,/link\.click\(\)/);});

test("Filters navigate to selected recording post-processing page; approval removed",()=>{const s=read("src/library-page.js"),h=read("post-processing.html"),p=read("src/post-processing-page.js");assert.match(s,/button\("Filters"/);assert.match(s,/post-processing.html#id=/);assert.match(s,/actions.append\(play,download,editAudio,remove\)/);assert.doesNotMatch(h,/id="processing-approve"|Approve Recording/);assert.match(p,/db.updateRecording/);});

test("rename is on Edit page and deletion confirmation is compact and card-local",()=>{const s=read("src/library-page.js"),h=read("recordings.html"),p=read("src/post-processing-page.js");assert.doesNotMatch(s,/button\("Rename"/);assert.doesNotMatch(h,/id="library-delete"|id="library-edit"/);assert.match(s,/confirmRow.className="library-download-options library-inline-delete"/);assert.match(s,/deletePanel!==confirmRow/);assert.match(s,/db.deleteRecording\(m.id\)/);assert.match(s,/partBox,confirmRow\)/);assert.match(p,/db.updateRecording\(record.id,\{title\}\)/);});

test("library and edit headings render two status pills without approval",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js"),s=read("src/library-page.js"),css=read("assets/styles.css");assert.match(h,/id="processing-status-row" class="recording-status-row"/);assert.match(p,/renderStatusRow\(\$\("processing-status-row"\),record\)/);assert.match(s,/renderStatusRow\(tag,m\)/);assert.match(css,/\.recording-status-pill\s*\{[^}]*border-radius:999px/);assert.doesNotMatch(read("recordings.html"),/Approved|Not approved/);});

test("inline title editor toggles the same button and removes separate rename form",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js");assert.doesNotMatch(h,/class="processing-rename"|>Save Name</);assert.match(p,/saveName.textContent=editingName\?"Save":"Edit"/);assert.match(p,/name.hidden=!editingName/);assert.match(p,/processing-name"\).hidden=editingName/);assert.match(p,/editingName=false;status.textContent="Recording renamed."/);});

test("processing automatically analyzes only when a saved derivative is unavailable",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js");assert.doesNotMatch(h,/id="analysis-run"|>Analyze Recording</);assert.match(p,/if\(await restoreProcessedOnLoad\(v\)\|\|v!==version\)return;void analyzeOnLoad\(\)/);assert.match(p,/async function analyzeOnLoad\(\)/);assert.match(p,/await analyzeRecording\(db,record.id/);assert.match(p,/analysisJob\?\.abort\(\)/);assert.match(p,/This recording contains no audio to analyze/);assert.match(p,/void load\(\);\s*$/);});

test("automatic analysis uses a changing heading and real progress",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js");assert.match(h,/id="analysis-heading"[^>]*>Inspecting Audio File<\/h3>/);assert.match(p,/analysisHeading.textContent="Audio File Inspection Completed"/);assert.match(p,/analysisHeading.textContent="Audio File Analysis Unavailable"/);assert.match(p,/progress.value=Math.round\(p\*100\)/);});

test("missing ambient sample gates analysis and starts the compact in-page sound test",()=>{const h=read("post-processing.html"),p=read("src/post-processing-page.js"),g=read("src/inline-ambient-test.js");assert.match(h,/id="processing-start-ambient"[^>]*>Start Ambient Sound Test/);assert.match(h,/id="processing-ambient-test"[^>]*hidden/);assert.match(h,/id="analysis-results" hidden/);assert.match(p,/if\(!ambientAvailable\)\{showAmbientRequired\(\);return;\}/);assert.match(p,/Audio File Inspection Incomplete/);assert.match(p,/clicked.after\(ambientPanel\)/);assert.match(p,/await runInlineAmbientTest\(sourceRecord/);assert.match(g,/navigator.mediaDevices.getUserMedia/);assert.doesNotMatch(h,/id="quality-instructions"|id="quality-start"/);});

test("inspection cannot complete with a saved but incompatible ambient sample",()=>{const p=read("src/post-processing-page.js");assert.match(p,/ambientProfile=inspectionAmbientProfile\(sample,m\)/);assert.match(p,/ambientAvailable=Boolean\(ambientProfile\)/);assert.match(p,/setAmbientReadiness\(sample,record\);\s*if\(!ambientAvailable\)/);assert.match(p,/setAmbientReadiness\(await db.getAmbientSample\(\),record\)/);});


test("save prepares original automatically and uses one location-aware save action",()=>{
 const s=read("src/library-page.js");
 assert.match(s,/activePartBox=partBox;void prepareDownload\(m,download,partBox\)/);
 assert.match(s,/await saveRecordingWav\(\{folder:folderSaver,blob:preparedWav,filename:preparedName/);
 assert.doesNotMatch(s,/Choose Location & Verify/);
 for(const page of ["record.html","backup.html","recovery.html"])assert.doesNotMatch(read(page),/Choose Location &amp; Verify/);
});

test("save attempts release the prepared WAV while keeping multipart controls available",()=>{const s=read("src/library-page.js");assert.match(s,/finally\{if\(!closed&&v===downloadVersion\)clearDownload\(\);busy=false;\}/);assert.match(s,/function closeDownloadOptions\(\)\{clearDownload\(\);if\(activePartBox\)\{activePartBox.hidden=true/);assert.match(s,/if\(!selectedRange&&plan.length>1\)/);assert.match(s,/Save each WAV part/);});

test("recording delete confirmation has only Cancel and combined Confirm Delete",()=>{const s=read("src/library-page.js"),d=read("src/device-delete.js");assert.match(s,/confirmRow.append\(warning,keep,confirm\)/);assert.match(s,/await deleteDeviceWavs\(/);assert.match(s,/await deleteProcessedDevice\(mp3Device\);await db.deleteRecording\(m.id\)/);assert.doesNotMatch(s+d,/Delete from My Recordings only/);});

test("Filters stay disabled until a complete verified WAV is saved and refreshes immediately",()=>{
 const s=read("src/library-page.js");
 assert.match(s,/const saved=recordingStatus\(m\).saved;edit.disabled=!saved/);
 assert.match(s,/tip.textContent="Save file before editing"/);
 assert.match(s,/if\(busy\|\|closed\|\|!recordingStatus\(m\).saved\)return/);
 assert.match(s,/closePanels\(\);await refresh\(\)/);
});

test("Filters has an accessible Back control in its page heading",()=>{const h=read("post-processing.html"),css=read("assets/styles.css");assert.match(h,/<div class="filters-page-heading"><h1>Filters<\/h1><a[^>]*href="recordings.html"[^>]*aria-label="Back to My Recordings">Back<\/a><\/div>/);assert.match(css,/\.filters-page-heading\s*\{[^}]*justify-content:space-between/);});
