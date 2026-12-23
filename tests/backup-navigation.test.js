import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../public/"+path,import.meta.url),"utf8");
test("backup hub links to backup, restore and interrupted recovery",()=>{
 const hub=read("backup-restore.html");for(const path of ["backup.html","restore.html","recovery.html","recordings.html"])assert.ok(hub.includes('href="'+path+'"'));
 for(const p of ["recordings.html","settings.html","backup.html","restore.html","recovery.html"])assert.ok(read(p).includes('href="backup-restore.html"'),p);
 const guide=read("help.html");assert.doesNotMatch(guide,/Already have a ZIP backup|Restore ZIP Backup|class="backup-entry"/);assert.ok(guide.includes('href="backup-restore.html">Backup</a>'));assert.ok(guide.includes('href="guide-step-1.html"'));assert.ok(read("guide-step-6.html").includes("Backup &amp; Restore"));
});
test("each bound control exists exactly once and uses native labels",()=>{
 for(const [page,script] of [["backup.html","backup-page.js"],["restore.html","restore-page.js"],["recovery.html","recovery-page.js"]]){
  const html=read(page),js=read("src/"+script);const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length,page+" duplicate IDs");
  for(const m of js.matchAll(/\$\("([^"]+)"\)/g))assert.ok(ids.includes(m[1]),page+" missing "+m[1]);
  assert.ok(html.includes('role="status"'),page);
 }
 const restore=read("restore.html");assert.match(restore,/<label for="restore-files">/);assert.match(restore,/<input id="restore-files"[^>]+multiple/);assert.match(restore,/<label id="restore-appearance-label"[^>]*><input type="checkbox"/);
});
test("backup controls support existing appearance, responsive large targets and no forced scrolling",()=>{
 const css=read("assets/backup-controls.css");assert.match(css,/min-height:72px/);assert.match(css,/var\(--surface\)/);assert.match(css,/@media\(max-width:40rem\)/);
 for(const p of ["src/backup-page.js","src/restore-page.js","src/backup-hub.js"])assert.doesNotMatch(read(p),/scrollIntoView\(|\.focus\(/);
});


test("Backup is a single consistent main-menu link on every page",()=>{
 for(const page of readdirSync(new URL("../public/",import.meta.url)).filter(p=>p.endsWith(".html"))){
  const nav=read(page).match(/<nav aria-label="Main navigation"[^>]*>[\s\S]*?<\/nav>/)?.[0];
  assert.ok(nav,page);assert.equal((nav.match(/href="backup-restore.html"[^>]*>Backup<\/a>/g)||[]).length,1,page);
  if(page==="backup-restore.html")assert.match(nav,/href="backup-restore.html" aria-current="page">Backup/);
 }
});
test("Backup navigation cannot interrupt an active recording",()=>{const h=read("record.html"),s=read("src/record-page.js");assert.match(h,/id="record-backup-nav">Backup/);assert.match(s,/enabled\(backupNav,!active&&!busy\)/);assert.match(s,/backupNav.addEventListener\("click",event=>\{if\(!available\(backupNav\)\|\|busy\)\{event.preventDefault\(\)/);});
