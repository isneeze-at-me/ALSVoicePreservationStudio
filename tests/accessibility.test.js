import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
const root=new URL("../public/",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
for(const page of readdirSync(root).filter(p=>p.endsWith(".html"))) test(page+" semantic accessibility basics",()=>{
 const html=read(page);
 assert.match(html,/<html lang="en">/);
 assert.match(html,/<title>[^<]+<\/title>/);
 assert.equal((html.match(/<h1[ >]/g)||[]).length,1);
 assert.match(html,/<a class="skip" href="#main">/);
 assert.match(html,/<main id="main"[^>]*tabindex="-1"/);
 assert.match(html,/<header[ >]/); assert.match(html,/<footer[ >]/);
 for(const svg of html.match(/<svg[^>]*>/g)||[]) assert.match(svg,/focusable="false"/);
 for(const select of html.matchAll(/<select id="([^"]+)"[^>]*>/g)) assert.ok(html.includes('for="'+select[1]+'"')||/aria-label="[^"]+"/.test(select[0]));
 if(page.startsWith("guide-step-")) assert.match(html,/aria-valuetext="Step [1-6] of 6"/);
});
test("microphone status and recovery semantics",()=>{const html=read("guide-step-1.html"),js=read("src/mic-guide.js");assert.match(html,/id="mic-status" role="status" aria-atomic="true"/);assert.match(html,/id="mic-recovery-title" tabindex="-1"/);assert.match(js,/aria-pressed/);assert.match(js,/deviceButtons = new Map/);assert.match(js,/tag.setAttribute\("aria-hidden","true"\)/);assert.match(js,/Next is available/);});

