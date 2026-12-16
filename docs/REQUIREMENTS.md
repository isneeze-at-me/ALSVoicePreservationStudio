# Requirements — v0.1
MUST items are release gates, not claims of implemented functionality. SHOULD items are planned enhancements.

| ID | Priority | Acceptance requirement |
|---|---|---|
| REC-01 | MUST | Explicit microphone permission; device selection where supported, test and meter. |
| REC-02 | MUST | Record, pause, resume, stop, review and save; no minimum session duration. |
| REC-03 | MUST | Preserve captured PCM WAV; target 48 kHz/16-bit mono where supported; disclose actual capture settings and processing. |
| REC-04 | MUST | Persist recoverable chunks during capture; test crash recovery and disclose lost tail. |
| REC-05 | MUST | Handle interruptions, disconnection, permission loss and quota failures without silently discarding saved audio. |
| REC-06 | MUST | Optional reading passages, adjustable text, free speech and user-controlled pacing. |
| PRJ-01 | MUST | Stable IDs, timestamps, durations, format, approval and processing history stored locally. |
| PRJ-02 | MUST | Restore project on same browser profile; distinguish approved and total duration. |
| PRJ-03 | MUST | Review, rename, approve and delete with confirmation; no automatic original deletion. |
| PRJ-04 | MUST | Monitor storage and request persistence; disclose limitations. |
| IMP-01 | MUST | Import common supported audio locally; validate size and decoding; retain original bytes. |
| IMP-02 | SHOULD | Supported video audio import and accessible segment selection. |
| AUD-01 | MUST | Estimate peak/RMS, clipping and noise; disclose limitations. |
| AUD-02 | MUST | Optional normalization (proposed -3 dBFS peak) and gentle noise reduction; never replace originals. |
| AUD-03 | MUST | Optional rumble/hum filters and edge silence trimming; no aggressive gating, internal pause deletion, pitch or speed changes. |
| AUD-04 | MUST | Before/after playback, reset and explicit approval; test quiet/breathy speech with consented or synthetic fixtures. |
| AUD-05 | MUST | Bounded processing, progress, cancel and low-memory handling. |
| EXP-01 | MUST | Individual and bulk downloads available for every saved original and derivative, from primary screens; no goal gating. |
| EXP-02 | MUST | WAV, MP3 and ZIP; locally bundled encoder; target 320 kbps MP3 where supported. |
| EXP-03 | MUST | ZIP contains audio, JSON, CSV, README and SHA-256 checksums. |
| EXP-04 | MUST | Cross-platform restore without account or server validation; safe duplicate and corruption handling. |
| EXP-05 | MUST | Optional interoperable encrypted ZIP after compatibility testing; plain exports always available; explain password loss. |
| EXP-06 | MUST | Provider-neutral exports and ElevenLabs guidance; manual external upload only, no API keys. |
| EXP-07 | SHOULD | Optional combining/splitting without changing originals. |
| PRIV-01 | MUST | No network transfer of audio, project data or microphone-derived metadata; no tracking or third-party asset loads. |
| PRIV-02 | MUST | HTTPS, isolated origin, restrictive security headers and reviewed bundled dependencies. |
| PRIV-03 | MUST | Explain browser storage, shared device, hosting logs and backup destination risks. |
| PRIV-04 | MUST | Delete all local project data with confirmation; explain downloaded copies and erasure limits. |
| A11Y-01 | MUST | WCAG 2.2 AA target; semantic controls, names, focus, keyboard/switch and screen reader testing. |
| A11Y-02 | MUST | Stable large targets, aim 48 CSS px or greater; no hover-only, drag-only or timed interactions. |
| A11Y-03 | MUST | Actual eye-gaze testing; no unexpected focus changes or automatic capture. |
| A11Y-04 | MUST | Zoom, reflow, contrast, portrait/landscape; status not color-only. |
| A11Y-05 | SHOULD | Spoken guidance stopped before recording. |
| COMP-01 | MUST | Regular responsive website; no PWA or installation dependency. |
| COMP-02 | MUST | Test Windows/macOS Chrome, Edge, Firefox; macOS Safari; iOS/iPadOS Safari and Android Chrome; test other browsers before claiming support. |
| COMP-03 | MUST | Feature detection and explicit fallback/support messages. |
| COMP-04 | MUST | Handle mobile calls, locks and background interruptions; optional wake lock; no promise of background capture. |
| SAFE-01 | MUST | Backup reminders and clear saved-versus-backed-up status. |
| SAFE-02 | MUST | No export gating; no destructive restore or update without consent. |
| SAFE-03 | MUST | Recoverable migrations and versioned schemas. |
| OPS-01 | MUST | Free, static deployment, reproducible builds and dependency/license inventory. |
| OPS-02 | MUST | Public user, privacy, compatibility, formats and release documentation. |