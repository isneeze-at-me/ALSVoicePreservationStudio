# Initial security review — 2026-12-15
Scope: Test commit 90903f73a75a93b3c18da28278330d9cb737d0fc; static HTML/CSS, four JS modules, package metadata, server configuration and privacy docs. No recording or import engine yet. Source review only; web retrieval of live domain failed. No live headers, TLS, server logs, cookie scope, exposed files or deployment integrity verified.

## Findings and changes
- No application network transmission API, third-party runtime library, remote asset, analytics, account, database or upload endpoint identified in current code. External GitHub links are intentional navigation. Hosting receives HTTP requests; parent-domain cookies, browser/OS services and host-injected resources remain unverified.
- Device IDs in DOM attributes were unnecessary; removed. Session storage retains selected opaque ID only when proceeding. Appearance settings contain enumerated values only. No encryption promised.
- Pending acquired microphone stream could remain active during asynchronous device enumeration when page is hidden/left. Track pending stream and stop on hide/leave; reject hidden capture; avoid enumeration after denial and outside active capture. Regression testing needed on mobile permission prompts.
- Add defense-in-depth DNS prefetch disable, same-origin opener/resource policies, deny common development/backup/executable files and development directories. Existing CSP blocks normal scripted network connections and unsafe inline code; it does not guarantee prevention of all exfiltration by compromised first-party code. No HSTS added until HTTPS and redirects verified. Apache/LiteSpeed compatibility must be tested; if unsupported directives cause errors, correct configuration before release.
- No known active exploit or private-data disclosure established. No historical secret scanning or host account audit completed.

## Deployment verification (pending)
Verify HTTP redirects to HTTPS, certificate and HSTS rollout (host-only initially), actual CSP/permissions/referrer/frame/nosniff/COOP/CORP/DNS headers, GET/HEAD behavior, no directory indexes, deny development and sensitive files, and no residual default PHP files or server-side handlers. Compare downloaded asset hashes to reviewed commit. Inspect cookies including parent-domain scope and response Set-Cookie; host/CDN logging and retention; browser Network and storage panels on all workflows, using synthetic audio only. Confirm no unexpected requests. Do not paste cookies, identifiers, or real voice samples into public issues.

## Operational risks
MFA on GitHub and Hostinger, least privilege, reviewed protected production branch, rotate credentials if exposed, review authorized integrations and deployment hooks, keep host and browser patched. Automatic Test deployment is a development convenience, not a production approval gate. Separate production origin and prevent broad parent-domain cookies. Source code is public; no secrets in repository or history. Review build action pinning and dependency provenance before release.

## Future recording/import requirements
Bound file sizes, duration, archive expansion and entry counts; reject traversal, duplicate paths, malformed metadata and unsupported types; render filenames as text; no execution of imported content; prevent silent data loss; explicitly disclose local storage and backup privacy; no upload or remote enhancement without separate informed user action. Test XSS, resource exhaustion, interrupted capture, quota, corrupt import and export recovery. Use OWASP secure headers guidance: https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html .

Step 2 extension: microphone samples processed solely in temporary memory, no recording/remote requests, no playback connection, no local persistence of results. Verify actual network traffic and microphone shutdown including late permission resolutions and hidden pages. DSP thresholds are heuristic and browser processing can affect them. No security policy relaxation.

Sequential Step 2 retains only bounded temporary level statistics, no raw recording or outbound requests. Pending permission timeout/cancel and late stream disposal included. No CSP relaxation. Verify on live devices.

Noise profile extension: opt-in session-scoped spectral statistics, sample rate and device ID are sensitive local metadata; no waveform saved. Validate bounded serialized profile, reject mismatched devices/rates, clear on opt-out and new calibration. No outbound traffic or CSP relaxation. Verify browser storage and session restoration behavior. No absolute privacy or audio quality guarantee.

Fixed gain calibration saves only bounded numeric gain, sample rate and opaque device ID in session storage; no PCM or network. Matching and bounds checked when loading. Actual recording integration pending.

Noise calibration storage is now automatic on usable completed ambient checks, disclosed in test details and privacy notice. Distinct session key has no opt-in semantics; enhancement remains explicitly disabled unless requested in future post-production. No raw audio or network transfers.

Test playback uses bounded in-memory MediaRecorder chunks and a local object URL. No persistent audio, no upload. CSP media-src blob: only, connect-src none unchanged. Recording stopped before releasing microphone; discard on cancellation, repeat, hidden or pagehide. Browser/device validation pending.

Navigation cleanup hardened: same-tab outgoing link clicks synchronously discard recording, pagehide and visibilitychange cover browser navigation and backgrounding, persisted pageshow prevents BFCache audio restoration. Pending encoding invalidated, timeout cleared, recorder event listeners detached, chunk references released, player unloaded and object URL revoked. Completed audio is not retained by a stored resolved promise. JavaScript cannot guarantee immediate physical RAM zeroization or browser/OS internal buffer erasure; application-owned references are released for garbage collection. Device verification pending.
