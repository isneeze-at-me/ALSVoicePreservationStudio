# Privacy and security architecture
HTTPS static server delivers code and assets only. Microphone, imported audio, processing and project storage remain in browser. No audio endpoints, authentication, analytics, tracking cookies, CDNs, remote fonts or telemetry. Ordinary hosting request logs may include IP addresses; minimize retention and disclose accurately.

- Separate origin voice.alsresources.org without WordPress scripts or shared cookies.
- Web Audio/AudioWorklet capture and analysis; reviewed locally bundled processing/encoding. Feature detect and disclose automatic speech processing if not controllable.
- IndexedDB manifests and bounded PCM ArrayBuffer chunks in the same atomic transaction; no OPFS dependency in schema v1. Recover committed chunks after interrupted capture and distinguish capture from committed save.
- Request persistent storage but never promise permanence or implicit encryption. Browser clearing, malicious extensions, compromised devices/deployments remain risks.
- Restrictive CSP, Permissions-Policy, nosniff, referrer policy, HSTS after validation; block unnecessary connections, framing and forms. Test workers and audio under actual policy.
- Pin dependencies, review licenses, reproducible builds, no real user recordings in repo/issues/logs.
- Validate import/ZIP expansion, traversal, duplicate paths, schemas and text rendering; stage restore before committing.
- Recoverable schema migrations; no silent deletion on update.
- Verify deployed network traffic during every audio operation, inspect actual assets, headers and hosting logs; public source does not prove deployed code matches. Test crashes, storage quotas, permissions, corruption and recovery. No absolute privacy claims.

## Phase 9 additions
Schema v2 retains original recording manifests/chunks, latest accepted ambient Blob and voice calibration, remembered directory handle and backup history in local IndexedDB. ZIP backups include original independently playable WAVs, current microphone test metadata/ambient audio and appearance settings; no voice-test waveform. ZIP/WAV files are plaintext and may sync according to the OS; no application-managed cloud or encryption. External copy verification records a past readback, not proof a file remains present. Restores stage before commit, skip existing IDs, and isolate historical calibration from active microphone tests. Original ZIP should be retained because historical calibration is not yet included in a later backup. Edit-route recording identifiers are placed in a URL fragment to avoid transmission in the request; older query bookmarks may already have been logged. No new network permissions, upload endpoint or third-party dependency. No absolute guarantee against malicious extensions, compromised code or host/OS behavior.
