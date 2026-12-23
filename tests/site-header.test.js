import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
test("all pages share the five masthead destinations in order; Record is always visible and initially disabled",()=>{
 const root=new URL("../public/",import.meta.url);
 for(const page of readdirSync(root).filter(p=>p.endsWith(".html"))){
 const html=readFileSync(new URL(page,root),"utf8");
 const nav=html.match(/<nav aria-label="Main navigation"[^>]*>[\s\S]*?<\/nav>/)?.[0];
 assert.ok(nav,page);
 assert.deepEqual([...nav.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(m=>m.slice(1)),[["index.html","Home"],["help.html","Getting Started"],["record.html","Record"],["recordings.html","My Recordings"],["backup-restore.html","Backup"]],page);
 assert.match(nav,/<a href="record\.html"[^>]*data-record-nav aria-disabled="true"[^>]*>Record<\/a>/,page);
 assert.match(html,/src="src\/main\.js\?v=record-menu-2"/,page);
 }
});
