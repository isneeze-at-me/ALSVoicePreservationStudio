# Engineering and public review standards
These are mandatory development and release requirements, supplementing REQUIREMENTS.md.

| ID | Requirement |
|---|---|
| ENG-01 | Publish complete human-readable application source, build scripts, deployment configuration templates, tests and documentation; exclude secrets and personal data. |
| ENG-02 | Use clear names, small cohesive modules and consistent formatting. Avoid obfuscation, unexplained generated code and unnecessary complexity. |
| ENG-03 | Document public interfaces, parameters, units, return values, errors, side effects and important invariants. Explain why non-obvious decisions exist, particularly audio DSP, storage, recovery, privacy and accessibility. Do not merely restate code. |
| ENG-04 | Maintain architecture and data-flow documentation, module responsibilities, storage schema, migration rules and threat model as features are implemented. |
| ENG-05 | Document exact setup, build, test and deployment commands, prerequisites and supported versions. Pin dependencies; publish licenses, provenance, checksums and source/build instructions for bundled libraries and WASM. |
| ENG-06 | Maintain requirement-to-test traceability, automated unit/integration tests and manual desktop/mobile/accessibility test procedures. Publish actual outcomes and known limitations, distinguish planned from verified. |
| ENG-07 | Maintain user guides, troubleshooting, recovery/export instructions and release notes in plain language. Update with every relevant change. |
| ENG-08 | Document significant architectural decisions with alternatives, rationale and consequences. Use descriptive commits and reviewed PRs. |
| ENG-09 | Provide a repeatable independent privacy audit: inspect network requests, storage, deployed headers and artifacts; publish steps for comparing a release build to deployed assets. |
| ENG-10 | Before public release, adopt an explicit maintainer-approved open-source license and verify all third-party license obligations. |

## Code review
Review correctness, failure paths, data durability, mobile limitations, accessibility, privacy and security. Original recordings must remain recoverable and exportable; comments must not overstate guarantees. Test with synthetic or explicitly consented non-public data. No secrets or real patient audio in source, public issues or fixtures.

## Documentation lifecycle
Each feature PR includes changed requirements, architecture/decision notes as applicable, interface and format documentation, reproducible tests and user-facing behavior. Keep documentation in the repository; use standard Markdown and open formats. Include known gaps instead of placeholders disguised as completed work. The release checklist must confirm public reviewability and applicable tests before merging production changes.

## Accessibility release gate
Target WCAG 2.2 AA; do not claim conformance until evaluated. All features must work without a mouse or sight, use semantic controls with stable names, roles and states, logical focus order, visible focus, text alternatives and concise live status messages. Do not announce audio meter frames or every timer tick. Recording, pause, stop, save, playback, errors and recovery must be operable with a screen reader and eye gaze. No forced time limits or audio-only instructions. See ACCESSIBILITY.md for the manual matrix and automated source checks. Screen reader regression testing is required before release.


## Security release gate
Review privacy and attack surface on every feature. Require no unexpected outbound requests, no sensitive logs, safe DOM APIs, least-privilege permissions, immediate stream disposal, explicit user actions, validated bounded imports, and documented deployment verification. Protect GitHub and hosting accounts with MFA and restrict production deployments to reviewed commits. Never treat CSP as a complete defense against compromised first-party code. See SECURITY-REVIEW.md.
