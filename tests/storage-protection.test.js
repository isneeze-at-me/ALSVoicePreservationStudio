import test from "node:test";
import assert from "node:assert/strict";
import {storageRisk,storageRiskMessage,protectionStatus} from "../public/src/storage-protection.js";
import {requestStoragePersistence} from "../public/src/recording-storage.js";
test("quota thresholds and unknown estimates",()=>{assert.equal(storageRisk(null),"unknown");assert.equal(storageRisk(NaN),"unknown");assert.equal(storageRisk(0),"critical");assert.equal(storageRisk(1024*1024),"low");assert.equal(storageRisk(16*1024*1024),"normal");assert.equal(storageRisk(2*1024*1024,192000),"critical");assert.equal(storageRiskMessage("unknown"),"");});
test("storage protection status is truthful",async()=>{assert.equal(await protectionStatus({persisted:async()=>true}),"granted");assert.equal(await protectionStatus({persisted:async()=>false}),"not-granted");assert.equal(await protectionStatus({}),"unsupported");assert.equal(await protectionStatus({persisted:async()=>{throw Error()}}),"unavailable");assert.equal(await requestStoragePersistence({persisted:async()=>false,persist:async()=>false}),"denied");});
