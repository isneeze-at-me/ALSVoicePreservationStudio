# Development roadmap
1. Static responsive foundation, accessible navigation, security headers and compatibility checks.
2. Capture and storage together: microphone test, PCM capture, chunk persistence, playback, WAV export and recovery. Do not expose real-user recording before export/recovery exists.
3. Recording management, approval, progress, standard ZIP backup/restore and corruption tests.
4. Local quality analysis and non-destructive normalization, filtering and gentle noise reduction.
5. Guided passages, free speech, import and accessible trimming.
6. MP3 exports, optional combining/splitting, interoperable encrypted ZIP and provider guidance.
7. Desktop/mobile hardware testing, accessibility, security audits, documentation and deployment.

## Release gates
No unresolved critical privacy, security, data loss or accessibility defects. Test crashes, full storage, corruption, migration and cross-platform independent ZIP extraction. Verify deployed network traffic and headers; test mobile call/lock/background interruptions and disclose limits. Test keyboard, screen readers, switch, eye gaze, zoom/reflow and WCAG 2.2 AA target. Test weak/breathy speech with consented or synthetic samples. Verify provider requirements before publication; no guarantee of clone quality or eligibility. Document known limitations, browser versions, licenses, deployment and rollback.

## Workflow
Test branch for development, reviewed PRs into main. Link requirements IDs to tests and commits; document decisions and user-facing behavior for eventual user guide. Proposed MIT license pending maintainer approval.