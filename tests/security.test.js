import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const root=new URL("../public/",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
test("static preview has no unexpected remote assets or network APIs",()=>{
 for(const p of readdirSync(root).filter(p=>p.endsWith(".html"))){const s=read(p);assert.match(s,/connect-src 'none'/);assert.doesNotMatch(s,/(?:src|poster)\s*=\s*["'](?:https?:)?\/\//i);assert.doesNotMatch(s,/<(?:iframe|form|object|embed)\b/i);}
 for(const p of readdirSync(new URL("src/",root)).filter(p=>p.endsWith(".js"))){assert.doesNotMatch(read("src/"+p),/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|RTCPeerConnection|sendBeacon|eval)\s*\(|\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/);}
});
test("security headers and pending microphone cleanup",()=>{const h=read(".htaccess"),s=read("src/mic-guide.js");for(const key of ["connect-src 'none'","frame-ancestors 'none'","microphone=(self)","X-DNS-Prefetch-Control","Cross-Origin-Resource-Policy","Options -Indexes"])assert.ok(h.includes(key),key);assert.match(s,/stopStream\(pendingStream\)/);assert.doesNotMatch(s,/dataset\.deviceId/);});
