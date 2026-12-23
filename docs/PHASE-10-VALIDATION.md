# Storage and backup release validation

2026-12-17 — Test branch. Use disposable synthetic or short test recordings only; never clear a browser containing irreplaceable recordings. Keep a separate verified ZIP before any destructive tests.

## Completed
- Full Node automated regression suite: 204 passed, 0 failed.
- On currently deployed HTTPS Hostinger site, Storage Diagnostics in remote Chrome: 8 required checks passed (IndexedDB read/write, integrity, capture lock, recovery, cleanup; persistence information available). This is not the new Test build or a physical-user-device test.
- ZIP verification and restore tests cover malformed/damaged archive, missing volumes, SHA-256, cancellation/duplicate handling through mock stores, historical override data, and original PCM equivalence. The new live storage diagnostic also exercises real IndexedDB ZIP restore when deployed, without accessing the actual library.

## Before production merge
1. Deploy Test to the test site and run Storage Diagnostics; all nine required checks must pass. Confirm no microphone prompt or access to real recordings.
2. On Edge/Chrome on Windows, Chrome on Android, Safari on iOS and macOS Safari, record test ambient, voice calibration and short original recording. Verify pause/resume, re-enter page, and playback.
3. Save an original WAV and full ZIP; verify each in the operating system, extract the ZIP independently, and play the WAV. Confirm native save remains explicitly unverified; direct picker readback matches bytes. Test chosen folder reuse, denied and revoked permissions, correct fallback, cancelled save, and same-name collision. Repeat with a multi-volume collection.
4. In a disposable browser profile only, stop capture via tab close, app suspension, and simulated microphone interruption; recover committed audio, confirm no overwrite. Use a second tab to test the competing lease. Reproduce quota and failed write safely in an isolated test origin.
5. Back up the disposable profile to a verified external ZIP, then clear cache only, and separately clear site data. Confirm external ZIP remains; restore into the empty profile, compare all recordings to extracted originals. Microphone tests must not silently activate across devices. Re-import the same ZIP and damage a copy of it; confirm no duplicates or changes to existing recordings.
6. Test screen-reader announcements, eye-gaze target accessibility, long recording/multipart memory usage, migration from an earlier schema, actual HTTPS response headers and absence of audio network requests.
7. Resolve historical restored-calibration re-export before release. Retain original ZIP in the meantime. Test backup history and status across repeat backup and restore.
8. Review CI results and obtain explicit approval before merging Test to main.

Persistent browser storage is not an independent backup and does not survive deliberate site-data deletion. A successful local diagnostic does not certify crash-proof storage or physical disk write durability.
