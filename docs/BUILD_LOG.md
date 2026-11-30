# Build log

## 27 November 2026 IST — Phase 0

- Read the 15 root Markdown files and the supplied planning conversation. Checked the public event page against the participant-dashboard requirements reproduced in the kit.
- Found an existing uncommitted scaffold on `codex/phase-0` with no commits. Reused the frontend, backend, Compose configuration and HTTP smoke test.
- Phase 0 plan: verify the host and existing foundation, build pinned dependencies, run the keyless main screen and health checks, then repeat those checks through Compose before committing the checkpoint.
- Windows 11 Home Single Language. Ryzen 7 7730U, 8 cores and 16 logical processors. Windows reported about 15.4 GiB visible RAM, 2.6 GiB free RAM at inspection and 66.2 GiB free disk on C:. WSL 2.7.14.0 is present with no registered distributions.
- Tooling: Git 2.55.0.windows.2, Node 24.15.0, npm 11.12.1, Python 3.13.14, Chrome 157.0.8103.80 and Edge 158.0.4370.45. Docker CLI was absent from PATH and the standard Docker Desktop CLI location was absent.
- Production frontend build, Python package consistency, native Uvicorn startup, all four HTTP checks and Chrome DOM smoke checks passed. Vite reported 1.90 s for the bundle build. There was no .env file.
- Compose validation and startup commands both failed at command discovery. The native server was left listening at http://localhost:3000. See [test results](TEST_RESULTS.md) for commands and evidence.
- Added these four Phase 0 evidence files. Phase 0 is open pending the Compose gate. The verified checkpoint and Phase 1 follow only after that gate passes.

## Docker verification — 27 November 2026 IST

- Installed Docker Desktop 4.100.1 through winget with the WSL 2 backend. Docker CLI and Engine 29.9.3, Compose v5.7.1. The Linux engine reported 16 CPUs and 8,008,667,136 bytes of memory.
- The first Compose build reached the public image pulls but failed because the existing shell could not find docker-credential-desktop. Added the Docker bin directory to that shell and retried with no .env or API keys.
- The successful build and health wait took 80.16 seconds. Docker reported an image size of 200,580,158 bytes and a healthy service on 127.0.0.1:3000. All four HTTP checks and three Chrome DOM smoke checks passed against the container.
- A fresh local clone of 3a5d55a passed Compose startup and the four HTTP checks with no .env or local build artifacts. Compose reached healthy in 26.86 seconds with some cached layers. Stopped the clone container and restored the primary app. Phase 0 is complete. Phase 1 begins with the real local Hindi speech round trip.

## Phase 1 — 27 November 2026 IST

- Added browser microphone recording and discard, local Hindi transcription, editable text for spoken playback, and real eSpeak NG WAV playback. These paths run in the same Compose service with no .env or application API keys.
- The base model returned English on the 11-second public Hindi clip. Tested different decoder settings, then switched to the pinned multilingual small model, which produced Devanagari with some word errors. Benchmarks and false recognition are recorded in TEST_RESULTS.md.
- Small-model Compose build and health wait took 164.52 seconds with dependencies cached and a fresh model download. Runtime log measured 3.43 seconds to load the model. Measured a 1,743,579,616-byte image, 464 MiB on disk for model assets, and a 474.5 MiB container memory snapshot after inference. This was not a peak memory measurement.
- HTTP, fixture-backed Chrome capture, simulated permission denial and network-isolated engine tests passed. The owner microphone and audible intelligibility check is pending. Phase 1 remains open.
- Owner microphone testing produced Hindi transcripts but failed the accuracy check. Started comparing a wider decoder search with the small model and a higher-capacity keyless model.
- Switched the running Compose app to large-v3-turbo after two excerpt comparisons. Verified the downloaded model against its published SHA-256. The Compose image built in 172.08 s after seeding the model cache. The container loaded the model in 24.29 s and used 1.057 GiB in one post-inference snapshot. Docker reported a 3,923,365,613-byte image. Both speech providers remain local and keyless.

- After the owner reported improved Hindi recognition and robotic playback, replaced the eSpeak NG playback endpoint with Piper 1.8.0 and the Rohan Hindi neural voice. The Docker build verifies the pinned ONNX model SHA-256. Whisper still uses the same model and settings.
- Owner accepted the improved Hindi voice and authorized continuing. Phase 1 complete.

## Phase 2 — Hindi teach-back

- Verified Phase 1 with the owner and committed it as e6517d6 before creating the Phase 2 branch.
- Added the fictional Hindi briefing, local speech input and playback, transcript confirmation, a conservative three-question rubric, supervisor review and a named SQLite volume.
- Keyless Compose build and live API tests passed. The browser assisted workflow also passed from the briefing through corrected answer, review, refresh and container recreation.
- Final browser retest covered the fixture-backed microphone and original/confirmed transcript separation. Review survived container recreation. Physical spoken training retest remains open.

## Antigravity QA corrections — 28 November 2026 IST

- Re-ran voice and training smoke tests and preserved Phase 2 as 0e5fb98. No matching credential patterns were found in source or the Git commits inspected.
- Moved readiness into a persistent app header. Reworked the Hindi flow with a large microphone control, live RMS animation, automatic prompt playback with native/manual fallback, pause, repeat and slower playback. Recorder tracks are released on stage change, and playback is paused before recording.
- Expanded Hindi phrase coverage and added eleven conservative regression cases. Playwright ran browser checks at 360, 390, 768 and 1280 px and repeated the virtual microphone and assisted supervisor flow through container recreation.
- Exact plain Compose start passed from a fresh clone of 83c8912. The clone fetched Piper and Python dependencies and used the cached Whisper binary. Restored the primary container and retained its data volume.

## Usability and enhanced speech follow-up — 28 November 2026 IST

- Implemented English-first navigation with independent interface, input, output and listen-first preferences. Added supervisor speech diagnostics and a sourced construction reporting practice module, retaining the fictional blue-desk module.
- Integrated optional Sarvam REST with server-only credentials. Preserve local fallback and let the worker retry the same retained clip when enhanced transcription fails. External calls require a key and explicit selection. User acceptance remains open.
- Exact plain Compose startup, simulated same-recording retry and live Sarvam synthetic checks passed. Restored the primary local app with the configured key; Local remains the default provider.


## 2026-11-28 · Conversational assessment checkpoint

- Reviewed the independent handoff and the five anonymized confirmed answers in the earlier review archive. Replayed the seven specified cases against commit `fbccb24` to establish the baseline.
- Added `backend/semantic.py` and revised `backend/training.py` for validated evidence, same-question follow-up, separate non-answer turns, transactional revalidation and review provenance. Existing Sarvam STT/TTS and recorder were retained.
- Updated the current training screen and added schema, regression, live semantic and keyless flow tests. The existing key accepted a synthetic JSON Schema probe before integration. No new account or credits were purchased.
- Windows, Docker Desktop and headless Chrome were used. Enhanced UI verification used synthetic typed input in a 390 px viewport. Physical microphone acceptance remains open.


## 2026-11-28 · Hands-free worker conversation

- The physical-use feedback at `4cdde33` established that the old questionnaire could pass tests while remaining hard to use. Source review found that play rejection required a manual restart, capture was click-driven and transcript confirmation gated every normal answer. Existing records showed confirmed answers and some assessment timing. They could not attribute missing commands or pauses to capture, playback or provider, since abandoned turns and raw audio were unavailable.
- Reused the REST speech provider, React frontend, FastAPI and SQLite. Added a separate dialogue flow, a worker conversation screen and a supervisor draft view. Kept the keyless practice and earlier exercises runnable.
- After live tests exposed over-credit for generic walkway references and quotes drawn from history, separated tutor and assessor, grounded each observation against the current utterance and kept sound observations when another proposed quote was invalid.


## 2026-11-28 · Independent QA reliability checkpoint

- Read the Antigravity report against `a92dd09` and confirmed the independent grading paths, unscoped evidence, ambiguous transcription errors, duplicate label, hidden caption and playback pause failure. The original named scratch scripts were not present. Added equivalent repeatable regression cases from the report.
- Synchronized assessment, spoken progress, and SQLite with the same effective-evidence merge. Added conservative grounding for explicit affirmative reporting and kept questions and corrections separate.
- Classified transcription failures, added request IDs and bounded recovery, and simplified the worker screen. The supervisor draft now includes timestamps and separates untouched objectives, uncertainty, corrected contradictions, and unresolved questions.


## 2026-11-30 · Post-submission reliability

- The owner reported submission complete. The submitted checkpoint stays on `codex/phase-2` at `2199939`. The new code is on `codex/post-submission-reliability`. The configured service on port 3000 and its database were kept intact.
- Addressed remaining independent QA findings using an isolated Docker preview and database. The transcript evidence guard and recognition timeout changed. Providers, Compose, review workflow and modules stayed the same.


## 2026-11-30 · Phase 3 multilingual preview

- Added Marathi and Bengali on a separate development branch, keeping the submitted build and the post-submission reliability preview intact. Localized the illustrative scenario opening, fixed questions, evidence feedback and closing in both languages.
- Connected speech locale choices to the existing Sarvam pipeline, with separate interface, input and output language settings. Changes apply to the next recording or reply. Switching input during listening discards the in-progress buffer and starts listening in the newly selected language.


## 2026-11-30 · Local release hardening

- Hardened the local API against unexpected Host names and foreign browser origins. Marked API responses private and uncached. Kept the submitted, reliability and multilingual previews on their original ports and volumes.
- Checked pinned speech model cards inside the running image, inventoried license questions before redistribution, and added independent reproduction instructions. A separate research agent reviewed vendor and repository sources. Findings and the product sequence are in COMPETITOR_REVIEW.md.
