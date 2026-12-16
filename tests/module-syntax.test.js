import test from "node:test";import assert from "node:assert/strict";import {readdirSync} from "node:fs";import {join} from "node:path";import {fileURLToPath} from "node:url";import {spawnSync} from "node:child_process";
const root=fileURLToPath(new URL("../public/src/",import.meta.url));
test("every browser JavaScript module parses",()=>{for(const file of readdirSync(root).filter(f=>f.endsWith(".js"))){const result=spawnSync(process.execPath,["--check",join(root,file)],{encoding:"utf8"});assert.equal(result.status,0,file+" "+result.stderr);}});
