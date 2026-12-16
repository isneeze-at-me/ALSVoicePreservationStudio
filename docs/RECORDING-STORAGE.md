# Recording storage foundation (schema 1)
Implemented before enabling real recording. No audio is collected by this module until called by a future recording controller. Test recordings remain temporary and separate.
 
## Compatibility decision
Use IndexedDB alone for both PCM data and metadata. It is the common browser API on the supported Windows/macOS desktop, iOS/iPadOS Safari and Android Chrome targets. Do not require OPFS, File System Access, Web Locks, service workers, installed apps or third-party libraries. Store bounded ArrayBuffers rather than browser-native encoded audio or filesystem paths. Avoid async gaps within IDB transactions and optional durability options. No fallback to volatile RAM for real recordings. If the write probe fails, block capture and explain the failure. Actual browser and device compatibility remains a release gate, not verified by API presence.
 
## Schema
Database alsvoice-recordings, version 1, origin and browser-profile scoped.
- recordings: key id (128-bit random hex); title, schemaVersion, UTC epoch timestamps in milliseconds, actual sampleRate, channels=1, bitDepth=16, encoding=pcm-s16le, gainDb (separate calibration metadata, never applied to original bytes), status recording/completed/interrupted, chunkCount, frames, bytes, approved, exportedAt.
- chunks: compound key [recordingId, sequence], recordingId index, frames, pcm ArrayBuffer. Little-endian signed 16-bit mono, maximum 1 MiB per chunk.
- control: key id; capture lease holds recordingId, random owner token and expiry. Transient synthetic write probes are deleted in their own transaction.
 
## API and invariants
openRecordingStore returns a connection with probe, list, get, begin, append, heartbeat, finish, recover, captureState, readChunk and close. All storage operations resolve only after transaction completion. Append commits data, counters and renewed lease atomically; add (not put) prevents overwriting existing chunks. Sequence starts at zero. Frames/sampleRate = seconds. Original samples never modified. No deletion or migration of original data in this phase. Schema upgrades must be additive or explicitly staged and verified.
 
One writer across tabs via transactional lease, renewed by each append or heartbeat; future recorder must heartbeat every 5 seconds, including paused state, and stop capture on lease failure. 30-second expiry allows explicit recovery after browser interruption. A stale writer cannot append after recovery. No automatic takeover. Wall-clock jumps may affect expiry; token fencing and transaction serialization prevent overwrites. Recovery preserves committed chunks, marks recording interrupted; uncommitted tail may be lost. A paused capture may be interrupted by background throttling, which must be handled by the future controller. No promise of background recording.
 
Storage estimate and persistent storage permission are optional/advisory; storage can still be cleared or evicted, and transactions can fail. Future controller must surface quota failures, stop safely, allow export of committed chunks, and never imply local storage is a backup. Request persistence only from explicit interaction. Do not expose real recording before WAV export, recovery UI and device tests are complete.
 
## Validation
npm test covers manifest, chunk validation/counters, lease boundaries, feature failure and storage permission handling. Real transaction integration fixture: run a localhost server from repository root (not public hosting): python -m http.server 8000 --bind 127.0.0.1. Open http://localhost:8000/public/index.html. From a separate localhost test HTML page without the studio CSP, import /tests/browser-storage.integration.js and call runStorageIntegration(). Fixture uses synthetic PCM, a uniquely named test database, two connections, simulated interruption and cleanup. Alternatively create a temporary HTML file at repo root with a module script importing the fixture and writing its result to textContent; never deploy it. Test on Windows Chrome/Edge/Firefox, macOS Safari/Chrome/Firefox, iOS/iPadOS Safari and Android Chrome. Verify private browsing, denied storage, quota exhaustion, tab lock/reload, crashes, lock/phone calls, persistence denial, browser restart, and independent WAV export once implemented. Tests not yet run on physical devices.
 
Requirements: REC-03/04/05, PRJ-01/02/04, SAFE-03, PRIV-01, COMP-02/03. This module is a foundation, not completion of those release gates. PCM capture, recording UI, export and full recovery UI remain pending.
