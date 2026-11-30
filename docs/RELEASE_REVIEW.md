# Local release audit

## Data and hosting

Compose binds to 127.0.0.1. The API rejects non-loopback Host names and cross-origin browser requests, and sets private no-store caching. This local installation trusts device users and shares one supervisor database. Before public use, implement authentication, tenant-level record access, retention, deletion and provider quotas. No public hosting or data migration was performed.

## Dependencies and asset terms

- The [faster-whisper runtime](https://github.com/SYSTRAN/faster-whisper/blob/v1.2.1/LICENSE) and [converted Whisper weights](https://huggingface.co/dropbox-dash/faster-whisper-large-v3-turbo) report MIT. Docker pins the weight revision and checks its SHA-256. The frontend has an npm lock file. Python versions are pinned in requirements.txt. Pip hashes remain open.
- The [Piper 1.8.0 runtime](https://github.com/OHF-Voice/piper1-gpl/blob/v1.8.0/COPYING) uses GPL version 3. Review redistribution obligations before distributing a prebuilt image or package.
- The pinned voice cards inside the image list different training data terms. Rohan was fine-tuned from Lessac. See the [Rohan dataset terms](https://www.iitm.ac.in/donlab/indictts/downloads/license.pdf) and [Lessac dataset terms](https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013/license.html). The parent voice repository metadata does not settle commercial use or redistribution for each asset. Confirm terms before redistribution.
- Cloud conversation sends consented audio and the limited context needed for Sarvam responses. Confirm provider retention and account terms before a real worker pilot.

## Independent reproduction

1. Obtain an authorized source checkout. Leave out the .env file and confirm port 3000 is free.
2. Run `docker compose up` and open http://localhost:3000. Wait for local speech readiness.
3. Run `python -m tests.smoke` and `python -m tests.local_boundary_smoke`. The latter creates and removes one synthetic worker session.
4. In Chrome, use a fictional worker ID. Check microphone consent, stop and retry, and review persistence. For cloud speech, configure your own server key. Complete a physical Hindi/Hinglish microphone run and native-speaker Marathi/Bengali checks before a pilot.

See TEST_RESULTS.md for observed results and COMPETITOR_REVIEW.md for the scale roadmap.
