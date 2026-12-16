# Phase 1 — website foundation
Version 0.0.1 development preview. No recording, persistence, import, processing or backup engine exists. The UI explicitly identifies these features as planned.

## Run locally
From the repository root, run `python -m http.server 8000 --bind 127.0.0.1 --directory public` (Python 3), then open http://localhost:8000/ in a browser. Stop the server with Ctrl+C. Do not expose this development server publicly. No dependency installation or build is required. Node.js 20+ is required only for tests: run `npm test`. CI targets Node 22.

## Structure
- index.html: semantic content and stable anchor navigation; works as an informational page without scripts.
- assets/styles.css: responsive layout, design tokens, text size and high contrast.
- src/capabilities.js: pure API presence checks, no permission requests.
- src/main.js: DOM bindings and in-memory appearance preferences.
- tests/: synthetic capability fixtures.
- .htaccess: proposed production headers, not applied by the local Python server.

## Data flow and privacy
HTML/CSS/JS served from one origin. No external assets, cookies, network API calls, audio capture, or project storage. Appearance state is memory-only. GitHub link is an explicit external navigation. The page CSP blocks connections; production headers also restrict framing. Future worker/audio/export features require carefully reviewed CSP changes. Hosting logs are outside this page's control.

## Deployment
Use a dedicated HTTPS origin. Deploy only the contents of public/ to the public document root, not the repository, tests or .git. Confirm HTTPS redirects, header behavior, no directory listing, no inherited tracking or WordPress scripts, and verify deployed assets match the reviewed commit. HSTS is deferred until HTTPS validation. If hosting rejects Options or Header directives, resolve with hosting configuration rather than silently dropping protections.

## Review and verification
Run npm test; inspect network panel after initial load and during checks/settings. No permission prompt or outgoing application requests should occur. Test keyboard navigation, visible focus, skip link, screen reader labels/status announcements, 200% zoom, 320 CSS px reflow, portrait/landscape, high contrast, text sizes and eye-gaze interaction. Verify on supported desktop and mobile browsers. Check that no real recording functionality is implied. Map checks to COMP-01/03, A11Y-01/02/04, PRIV-01/02 and ENG-01–09; full requirements remain unverified.

Status at initial commit: test fixtures and CI definition added; actual CI, browser, assistive technology, hosting and security verification pending. No production deployment authorized.

## Simplified interface revision
Home now presents three large illustrated actions and a short privacy reassurance. Separate record, recordings, privacy, help and accessibility pages contain only relevant details. Device capability details are expandable. Inline decorative SVG is hidden from screen readers. Appearance preferences use localStorage with an in-memory fallback; no personal data. Deploy all six HTML files, assets and src. Verify navigation, narrow-screen layout, keyboard focus, text sizing across pages, and storage-blocked behavior. No recording functionality added. Browser testing pending.

## Beginner quick-start revision
Home cards are Getting Started, Record, and My Recordings. Getting Started links to help.html, a four-step visual guide with native More info disclosures (microphone, quiet environment, speech preparation, recording). File-saving controls belong only with existing recordings, not on home or empty library screens. Prefer Save audio file, Create backup, Restore backup and Import audio rather than terminology suggesting server transfers. Verify disclosure keyboard/screen-reader behavior, mobile reflow and all navigation. Recording remains unimplemented; browser tests pending.

## Six-step guided introduction
The Getting Started overview lists six illustrated steps without disclosures. I'm ready to start opens guide-step-1.html. Six static guide pages provide concise instruction, progress and Previous/Next navigation, with a link to the overview. Step 4 and 5 link to the existing device/setup page and explicitly disclose that microphone testing and recording are pending. Step 6 explains saving copies and backup without exposing nonfunctional export controls. No guide progress is stored; navigation never requests microphone access or starts recording. Deploy guide-step-1.html through guide-step-6.html along with the other public HTML files. Verify every link, ordered progression, keyboard focus, progress announcements, text zoom and mobile layout. Browser testing remains pending.

The overview's start action spans the full guide width with an 88 CSS px minimum height and larger text; verify keyboard focus, zoom and mobile reflow.

## Adaptive microphone setup
Step 1 uses src/device-guide.js for local advisory platform detection and instructions, and src/mic-guide.js for accessible controls. Reads UA/platform, touch count for iPad desktop mode, and platformVersion client hint only when available. No model lookup, external request, telemetry, persistence or microphone permission. Windows NT 10 alone is ambiguous; Windows client hint 13+ indicates Windows 11 family, 1–10 indicates Windows 10 family; unknown versions use generic instructions. Mac version hints may be unavailable; never infer from frozen UA. Manual override takes precedence. External microphone selection changes connection and routing guidance, not actual hardware. Mobile routing depends on OS/browser; test in Step 4 when capture is implemented. Sources reviewed: https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11 ; https://support.microsoft.com/en-us/windows/hardware/drivers/how-to-set-up-and-test-microphones-in-windows ; https://support.apple.com/en-euro/guide/mac-help/mchlp2567/mac ; https://support.google.com/chromebook/answer/13128177 ; https://support.google.com/chromebook/answer/114662?co=GENIE.Platform%3DAndroid . Added synthetic tests; runtime and hardware validation pending. Verify manual override, unavailable hints, mobile routing, keyboard/eye gaze and narrow-screen layout.

### Version detection refinement
Try OS version client hints and applicable UA version tokens locally. Treat Windows NT 10, frozen Mac 10.15.7 and reduced Chromium Android 10 as ambiguous rather than exact versions. iOS/iPadOS UA version is advisory; desktop-mode iPad may hide it. The OS menu is always available for correction, with I don't know and Windows/Mac unknown-version choices; generic instructions remain usable. No new data storage or network activity. Added synthetic regression cases; runtime verification pending.

## Microphone discovery (supersedes OS detection)
Step 1 no longer runs OS detection or displays OS-specific setup guidance. It uses getUserMedia and enumerateDevices locally to request access and discover browser-visible audio inputs, selects the current default track when identifiable, and displays large native buttons. An exact device constraint validates an explicit selection. Next remains disabled unless a selected track is live and unmuted; denial, errors and disconnection block advancement. A refresh button retries permission and discovery; devicechange refreshes the list where supported. The permission-check stream is stopped on pagehide and before advancing; stale async streams are stopped. Only the opaque device ID is kept in sessionStorage on advancing, for future capture to revalidate; no labels or audio stored. Step 4 capture is not yet implemented. Browser may expose only one input or hide labels/IDs, and mobile routing may differ. Test allowed, denied, unplugged, Bluetooth, busy device, browser back, blocked storage, permission gesture and exact device selection on physical hardware. The old device-guide module and tests are removed. No browser/hardware test has been performed yet.

## Cross-platform microphone access refinement
Capture is the authoritative permission check; enumerateDevices and Permissions API are optional. Explicit Allow microphone access button retries within a user gesture. A successful live default stream remains selectable even when the browser hides device IDs/labels or enumeration fails. No synthetic key is sent as a device constraint or persisted. Mobile backgrounding releases capture; foreground requires re-access. Explicit selection validates exact constraints; permission revocation, muted/ended tracks and backgrounding disable Next. Device list refresh is non-disruptive while a verified stream remains live. No audio is sampled or stored. Test iOS/iPadOS Safari, Chrome Android, Samsung Internet, Firefox Android, Windows Edge/Chrome/Firefox and Mac Safari/Chrome/Firefox with built-in, USB and Bluetooth inputs where supported. Browser hardware exposure is not guaranteed; HTTPS is required on remote devices. Synthetic tests added, physical hardware validation pending.

## Microphone selection visual refinement
Use full-width native device buttons with 88 CSS px minimum height, 1rem spacing, filled accent background for the selected device, and a separate contrasting Selected label. Long names wrap within their own grid column; on narrow screens the badge stacks below. Preserve aria-pressed, focus indicators, high contrast and existing permission logic. Remove accidental literal backslash-n from Step 1 HTML. Version the Step 1 stylesheet URL to avoid stale browser cache during development. Verify with long labels, 320px viewport, zoom and high contrast. Physical browser verification pending.

## Static deployment boundary
All runtime HTML, CSS, JavaScript and .htaccess now reside in public/. Relative URLs remain unchanged. Hostinger PHP/HTML Git deployment: repository ALSVoicePreservationStudio, branch Test, source directory public/ (select the public folder), destination public_html for voice.alsresources.org. Verify existing destination files are not left behind, HTTPS, actual response headers, no exposed development files, and microphone access. Enable automatic deployment only after confirming the first deployment. Local server must use --directory public; npm test remains at repository root. Test imports updated. No hosting or hardware tests performed by this commit.
