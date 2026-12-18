# Data protection and loss prevention
Phase 1 source audit — 2026-12-17. Branch Test. Source review, not physical-device or fault-injection certification.

## Current storage inventory
- recording-storage.js: IndexedDB alsvoice-recordings schema 2; recordings manifests, chunks keyed by recording ID and sequence, control (capture lease, latest-ambient, latest-voice). Original mono PCM signed 16-bit at native context rate. Chunk and manifest counters commit in one transaction. Version changes close connections; migration v2 intentionally removed legacy voice-test audio.
- pcm-capture-worklet.js / pcm-recorder.js: one-second chunks; bounded queue, acknowledgement after commit, stop flush, pause/resume. On quota, microphone loss, hidden page, or audio context interruption, stop and retain committed chunks; uncommitted tail can be lost. A 30-second lease renewed every five seconds fences competing captures.
- recovery.js: explicit stale-lease recovery marks interrupted, without deleting chunks; orphaned recording manifests are reported but not recovered by this helper.
- ambient-sample.js / calibration-tests.js / comfort-guide.js: singleton accepted ambient Blob, profile and result; voice calibration metadata only (no persistent voice-test waveform). Session storage holds selected mic, temporary gain and noise profile. New ambient sample can replace previous one. Preserve existing accepted sample on failed retest.
- main.js: localStorage alsvoice-appearance-v1 for accessibility settings.
- post-processing-page.js: enhanced previews are memory-only; cleared on navigation. No saved enhanced files currently in the database.
- library-page.js / wav-export.js: validated original WAV assembled from committed chunks; 64 MiB PCM limit per part, large recordings split. Blob URL save via native browser; no confirmation of disk write. Manifest exportedAt exists but cannot prove saving.
- record-page.js: write/read/delete probe, estimate check (1 MiB), manual persistence request. No independent backup or continuous quota warning.

## Risks and priority
P0: All durable studio data is origin-bound; site data deletion, profile loss or device failure can destroy everything. Persistent storage helps eviction only. Build external ZIP backup and safe restore before expanding enhancement.
P0: User-visible recording saved means browser commit, not external file. Distinguish these states; offer immediate device copy.
P1: Normal IDB completion is not a universal physical disk flush. Evaluate strict durability for critical writes with fallback, and test performance. Interruption can lose queued/uncommitted audio; do not promise zero loss.
P1: Explicit stale-lease recovery and orphan detection need end-to-end validation; never discard or auto-delete partial recordings. Check capture conflicts before backup/restore.
P1: Storage estimate is advisory; monitor during recording and retain committed chunks on failure.
P1: Latest-only calibration replacement can lose history and old recordings may no longer match. Backup current accepted sample and metadata; consider versioned calibration separately.
P1: Microphone IDs can change after site-data deletion or across devices; restore calibration as historical until compatibility is verified.
P1: Existing WAV export parts and mobile memory limits require bounded ZIP writing; no silent truncation or omitted files.
P2: Existing enhanced previews and voice-test audio are transient; backup must describe what's actually included. If persistent derivatives or voice-test audio are added, explicitly define retention/privacy first.

## Execution order
2. Persistence request in explicit setup gesture; truthful status; quota monitoring; durability and migration tests.
3. Recovery and interruption tests, orphan recovery and non-destructive integrity checks.
4. Immediate original WAV save; feature-detected direct device writing and verified close/readback when available; native save fallback explicitly unverified.
5. Standard ZIP: original WAV files (ordered parts for large recordings), actual ambient audio format, calibration JSON, recording metadata, settings, manifest, SHA-256 checksums and README. Include enhanced files only when actually saved. Do not invent voice-test waveform. Preserve raw PCM and filenames with collision-safe IDs. Local-only processing, no remote libraries; bounded memory, ZIP64 or explicit multi-archive strategy for large data.
6. Restore: validate paths, size, schema, checksum and WAV format; stage before commit; merge without overwriting existing recordings, no delete of source; reject active capture conflicts; revalidate hardware; preserve existing data on failure.
7. Backup management: track changes and distinguish prepared/requested/verified backup; never overwrite last good archive; optional folder permission on supported browsers, manual native fallback on mobile.
8. Accessible Backup & Restore UI, setup restore entry, post-record reminder, Save terminology and no unexpected scrolling.
9. Privacy review: no server audio, no telemetry, local libraries; explain ZIP is not encrypted by default and may be copied by OS cloud sync.
10. Automated tests and real desktop/mobile tests: interruption, quota, migration, duplicate restore, corrupt ZIP, cache vs site-data clear, independent extraction, permission denial and large archives.
11. Commit to Test, validate CI and Hostinger, user approval before main merge.

## Release gates
No destructive database migration; no production recordings used in test fixtures. Keep standard WAV independently playable. Never claim a save is verified from a browser download event. Never delete the last good backup. No mandatory accounts/cloud. Current audit does not certify browser behavior or CI. Existing failing legacy expectations need reconciliation before release.

## Phase 2 implementation — 2026-12-17
Implemented strict durability hint for readwrite transactions with unsupported-options fallback; schema unchanged. Setup start requests persistence with a bounded navigation delay; Settings offers status and retry. Recorder checks advisory quota at readiness and every five seconds during capture/paused state, warning without discarding audio. Thresholds: critical below max(1 MiB, ten seconds PCM); low below max(16 MiB, 120 seconds PCM). Existing quota failure recovery and capture lease retained. Added unit tests for thresholds and status. Physical-device, migration, strict-write throughput and CI validation pending. ZIP backups remain unimplemented.

## Phase 3 implementation
Added transactional recovery of stale-lease and orphaned drafts with sequential PCM chunk, byte and frame count checks before marking interrupted. No audio deleted; invalid drafts left untouched. Automatic recovery on record-page readiness, manual recovery retained. Already received chunks drain on interruption when the database remains writable; a failed append blocks later writes. Browser termination can still lose uncommitted data. No schema changes. Physical interruption, quota, concurrency and automated regression validation remain pending.

## Phase 4 implementation
Immediate original WAV preparation after recording; explicit native save link and feature-detected file picker on recording and library pages. Picker writes, closes, then compares bytes in 1 MiB slices. Native save requests are not verified. Large recordings retain existing bounded WAV parts. No automatic folder writing yet; defer to Phase 7 after ZIP safety. No persistent external-copy flag; verified status applies to current file/part only. Added verification tests; CI and physical mobile/desktop testing pending.

## Phase 5 implementation
Added Backup Recordings from My Recordings. Plans a consistent finalized-recording snapshot; refuses active/unrecovered drafts or missing PCM. ZIP32 STORE uses original PCM WAV parts, ambient Blob in its recorded MIME format (unknown type uses .bin), historical calibration JSON, whitelisted appearance settings, per-volume manifest and SHA-256 for payloads, README. Empty finalized recordings retain metadata only. File paths include full recording IDs. Large collections use independent ZIP volumes (72 MiB audio budget, 96 MiB archive limit; prepare one at a time). Each volume repeats calibration/settings and identifies its backup set and volume count. Save reuses remembered folder and verifies byte-for-byte where supported; file picker and ordinary native save alternatives. Native save is unverified. No storage schema changes or network transfer. ZIP is not encrypted. Very large metadata or invalid data fails explicitly, never silently truncates. Calibration/settings are captured at planning time, not updated between volumes. Restore, persistent backup history, automation and real-device checks remain future phases. Node tests and Python standard-library independent extraction verified a synthetic WAV and ZIP checksums; mobile memory behavior, live browser and CI remain unverified.

## Phase 6 implementation
Added Restore Recordings links from My Recordings and Backup Recordings. Select all ZIP volumes belonging to one backup; strict STORE ZIP32 parser rejects unsafe paths, duplicates, unsupported ZIP features, malformed bounds, CRC failures, SHA-256 failures, unknown payloads, inconsistent metadata, incomplete sets and WAV format/length mismatches. Validate all selected volumes before writing. Original PCM is re-chunked without resampling. Restore stages bounded chunks in existing IndexedDB with a five-minute journal lease; staged chunks have no visible recording manifest. Commit publishes all new manifests and historical calibration in one transaction; skips existing IDs without overwriting. Active capture blocks restore, transaction checks prevent capture/restore races, and cancellation removes only journal-owned staged chunks; a future restore can clean an expired journal. Schema remains 2. Ambient audio and historical calibration are retained under the backup ID and never replace active microphone tests. New tests are required before recording; historical calibration has no active-use or re-export UI yet, so keep original ZIP. Accessibility settings restore only on explicit checkbox. No source files edited or deleted and no server data transfer. Eleven local backup/restore tests passed; attempted Chromium IndexedDB integration test could not launch because the browser executable was missing. Actual browser transaction, crash, quota, and physical mobile validation still required before release.
