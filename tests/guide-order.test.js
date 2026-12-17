import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
test("conversation guidance precedes microphone checks",()=>{for(const [file,next] of [["guide-step-2.html","guide-step-3.html"],["guide-step-3.html","guide-step-4-ambient.html"],["guide-step-4-ambient.html","guide-step-4-level.html"],["guide-step-4-level.html","guide-step-5.html"]])assert.ok([...read(file).matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>Next[\s\S]*?<\/a>/g)].some(m=>m[1]===next),file);});
test("checks share step four and previous navigation",()=>{assert.match(read("guide-step-4-ambient.html"),/aria-valuetext="Step 4 of 5"/);assert.match(read("guide-step-4-level.html"),/aria-valuetext="Step 4 of 5"/);assert.match(read("guide-step-4-ambient.html"),/href="guide-step-3.html">Previous/);});

test("the redundant listening page is bypassed in both directions",()=>{assert.doesNotMatch(read("guide-step-4-level.html"),/href="guide-step-4.html"/);assert.match(read("guide-step-5.html"),/href="guide-step-4-level.html">Previous/);assert.match(read("src/legacy-listening-redirect.js"),/location.replace\("guide-step-5.html"\)/);});

test("Getting Started ends at step five",()=>{assert.doesNotMatch(read("help.html"),/Keep your recordings safe/);assert.doesNotMatch(read("guide-step-5.html"),/href="guide-step-6.html"/);assert.match(read("guide-step-5.html"),/href="record.html">Go to Record/);});
