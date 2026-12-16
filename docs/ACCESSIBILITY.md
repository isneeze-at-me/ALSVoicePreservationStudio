# Accessibility review and test plan

Target WCAG 2.2 AA (https://www.w3.org/TR/WCAG22/). This is a source-level review, not a conformance certification. All 12 current HTML pages reviewed for titles, language, headings, landmarks, labeled native controls, skip navigation, decorative SVGs and guide navigation. Step 1 had unstable device button identities, changing accessible names and focus loss when controls disappeared. Revised to reuse buttons, expose selection via aria-pressed, retain focus during requests, announce readiness, and focus recovery heading after an explicit failed attempt. Current page and guide progress labels added. No runtime dependencies added.

## Manual release checks (not yet performed)
- Windows: NVDA with Firefox and Chrome/Edge; Narrator with Edge; JAWS if available.
- macOS: VoiceOver with Safari.
- iOS/iPadOS: VoiceOver with Safari.
- Android: TalkBack with Chrome.
- On each: navigate all pages by landmarks/headings/links; activate skip link; navigate forward/back; change settings; check device; enable microphone; deny then retry; hear selected device and readiness; switch devices; disconnect; refresh; navigate Next; confirm no focus loss or repeated announcements.
- Keyboard-only: Tab/Shift+Tab, Enter/Space, visible focus, no traps, 200% zoom and 320 CSS pixel reflow; high contrast/forced colors. Eye gaze: maintain generous target size and no unexpected timed actions.
- Future recording: spoken state transitions and accessible playback, errors and recovery; avoid continuous meter announcements. Do not add features that require sight.

Automated source assertions are regression guards, not actual screen reader testing. Record browser/OS/AT versions and outcomes before production release.

Step 2 manual checks: activate each check, hear start and completion or failure, stop early, repeat, skip, deny permission, background and return, disconnect. Visual meter excluded from accessibility tree to avoid continual announcements; equivalent textual results and suggestions are available. Check focus on Stop, completion and repeat, and ensure no forced speaking or timing requirement. Verify screen readers do not audibly contaminate measurements; users can repeat or skip.

Step 2 now has separate pages. Check focus moves to Cancel during capture and results heading on completion, with textual pass/fail and numeric maximum announced once. Graph has equivalent per-second table; meter/countdown are visual only to prevent repetitive screen reader announcements. Skip and unavoidable-noise continuation remain available. Test on actual AT and mobile browsers.

Step 2 start/repeat aligns the live test panel at the top of the viewport, while focus moves to Cancel without scrolling it into view first. Completion aligns results if focus is still within the test transition. No animated scrolling. Verify on small screens and with enlarged text; users may still need to scroll to see all controls.

Ambient test now lasts 15 seconds and announces duration and selected ten-second range; graph table remains accessible. Mic level test remains ten seconds.

Gentle Noise Reduction is one native checkbox switch, Off by default, with visible and announced status. Disabled when profile is unavailable; never blocks continuing. Verify screen reader state announcement, large label hit area, and toggle on/off plus repeat behavior.

Voice level test reading prompt remains visible while recording; up to 20 seconds with early Finish Test, Cancel and skip. No mandatory phrase, pace or score. Result graph has equivalent table and text, focus returns to results after Finish. Verify on physical devices.

Voice check now allows 40 seconds, early finish and automatic digital gain estimation. No instruction to speak louder; physical adjustments are fallback only. Live gain estimate is visually updated without repeated announcements; final gain result visible. Verify screen reader and eye-gaze operation.

The ambient results noise reduction switch and associated status are removed. Setup remains focused on test results; future post-production will provide the sole optional enhancement control.

Both test results offer large native Play Test Recording / Stop Playback buttons; no auto playback. Status indicates unavailable audio. No detailed measurement data restored. Physical device testing pending.
