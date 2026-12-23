import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
test("pages have no redundant breadcrumb links before their content",()=>{
 const root=new URL("../public/",import.meta.url);
 for(const page of readdirSync(root).filter(p=>p.endsWith(".html"))){
  const html=readFileSync(new URL(page,root),"utf8");
  assert.doesNotMatch(html,/<main\b[^>]*>\s*<section\b[^>]*>\s*<a\b[^>]*>(?:Getting Started overview|Back to home|Back to recording setup|Backup &amp; Restore)<\/a>/,page);
  assert.match(html,/<nav aria-label="Main navigation"/,page);
  assert.match(html,/<a class="skip" href="#main">/,page);
 }
});
