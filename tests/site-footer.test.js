import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
test("every page has a linked footer brand, copyright and existing information links",()=>{
 const root=new URL("../public/",import.meta.url);
 for(const page of readdirSync(root).filter(p=>p.endsWith(".html"))){
 const footer=readFileSync(new URL(page,root),"utf8").match(/<footer\\b[\\s\\S]*?<\\/footer>/)?.[0];
 assert.ok(footer,page);
 for(const link of ["https://alsresources.org/","settings.html","privacy.html","help.html","https://github.com/isneeze-at-me/ALSVoicePreservationStudio"]) assert.ok(footer.includes('href="'+link+'"'),page+" "+link);
 assert.match(footer,/© <span data-copyright-year>\\d{4}<\\/span>/);
 }
});
