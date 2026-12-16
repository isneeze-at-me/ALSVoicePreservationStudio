# Open formats and portability
No proprietary extension or container. Immediately export each saved recording; preserve imported source bytes and captured PCM WAV. Enhanced WAV and optional MP3 derivatives are separate. Document actual sample rate and bit depth; target 48 kHz/16-bit mono WAV and 320 kbps MP3. Segment oversized WAV if necessary.

## Standard ZIP layout (proposed v1)
- Original_Recordings/recording_ID.wav
- Imported_Originals/ID.original-extension
- Enhanced_Recordings/recording_ID.wav
- ElevenLabs_Ready/recording_ID.mp3
- Reading_Passages/ID.txt
- Project.json
- Recording_History.csv
- Quality_Reports.csv
- Checksums.txt
- README.txt

Optional folders only when applicable. UTF-8 JSON includes schema version, stable IDs, UTC timestamps, durations, paths, actual audio parameters, approval, processing settings and provenance. UTF-8 CSV with headers and safe escaping. SHA-256 payload checksums and plain-text instructions. Document exact schema before implementation.

Optional encryption uses documented interoperable standards (e.g. AES ZIP after testing independent tools). No server key escrow; forgotten passwords may be unrecoverable. Plain ZIP and individual files remain available. Restore validates paths, schemas, integrity and duplicates locally; no silent overwrite. Users can extract backups independently even if site disappears. Browser storage is not a durable archive; OS may sync downloads according to user settings.