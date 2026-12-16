# ALS Voice Preservation Studio
Preserve your voice. At your own pace.

A free, accessible, privacy-first regular responsive website for people living with ALS and caregivers. Record, review, enhance, organize, back up and export voice samples for preservation and optional voice cloning.

Status: planning; not yet implemented or security tested. Proposed deployment: voice.alsresources.org. No installation, accounts, tracking, paid APIs or remote audio processing.

## Documentation
- [Scope](docs/SCOPE.md)
- [Requirements](docs/REQUIREMENTS.md)
- [Privacy](docs/PRIVACY.md)
- [Open formats](docs/FORMATS.md)
- [Roadmap](docs/ROADMAP.md)

Development: Test branch, reviewed changes to main. Proposed MIT license pending maintainer approval. Preserve original recordings, prioritize accessibility and recovery, and guarantee unrestricted standard-format exports as a design requirement.
## Local preview and hosting
Serve only the `public/` directory: `python -m http.server 8000 --bind 127.0.0.1 --directory public`. For static hosting, deploy the contents of `public/` (including `.htaccess` on supported hosts). Run `npm test` from the repository root. See [foundation instructions](docs/FOUNDATION.md).
