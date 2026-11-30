# Test results

## Phase 0 — 27 November 2026 IST

| ID | Mode and environment | Command or steps | Expected | Actual | Result | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| P0-01 | Automated, Windows Node 24.15.0 | `npm.cmd --prefix frontend ci` then `npm.cmd --prefix frontend run build` | Locked install, TypeScript and production bundle | 21 packages installed, Vite 7.3.8 built JS/CSS in 1.90 s | Pass | frontend/dist/index.html and generated assets |
| P0-02 | Automated, Windows Python 3.13.14 | `python -m venv .venv`, `.venv/Scripts/python.exe -m pip install -r requirements.txt`, then `.venv/Scripts/python.exe -m pip check` | Pinned packages available and dependencies consistent | Reused existing venv packages. No broken requirements found | Pass | requirements.txt |
| P0-03 | Automated, native Windows with no .env | `.venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 3000`, then `python tests/smoke.py` | Health, capabilities, home and assets return 200. Unknown API route returns 404 | Application startup complete. All four smoke checks passed. Health status ok, version 0.1.0. ASR and TTS unavailable | Pass | [tests/smoke.py](../tests/smoke.py) and this ledger |
| P0-04 | Automated, Chrome 157.0.8103.80 headless, native app | Load localhost with `--dump-dom` and `--window-size` of 360×800, 768×800 and 1280×800 | Main heading and both API-backed unavailable labels render | DOM assertions passed at all three requested window sizes | Pass | This ledger |
| T01-a | Automated attempt, Windows | `docker compose config` | Compose resolves configuration without a .env | PowerShell reported that docker was not recognized | Blocked | This ledger |
| T01-b | Automated attempt, Windows | `docker compose up --build -d --wait` | Build starts a healthy Linux container and the app opens at localhost:3000 | PowerShell reported that docker was not recognized. No container build or start occurred | Blocked | This ledger |
| T01-c | Separate evaluator machine | Repeat Compose and browser smoke checks from a fresh clone | Keyless startup and working main page | Pending | Not run | [TEST_PLAN.md](../TEST_PLAN.md) |

The browser test exercised rendered DOM and live fetch. Visual layout, assistive technology, real audio, container timings and container resource use were not measured. T02–T18 release requirements remain open.

## Docker retest — 27 November 2026 IST

| ID | Mode and environment | Command or steps | Expected | Actual | Result | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| T01-a retry | Docker Desktop 4.100.1, Compose v5.7.1, WSL 2 | docker compose config --quiet | Valid configuration without .env | Exit 0 | Pass | docker-compose.yml |
| T01-b retry | Same environment | docker compose up --build -d --wait, docker compose ps, docker compose logs --no-color app | Linux service healthy on port 3000 without API keys | Healthy in 80.16 s including pulls and build. Uvicorn startup complete and health returned HTTP 200. Image size 200,580,158 bytes | Pass | Docker command output and this ledger |
| T01-d | Python against Compose | python tests/smoke.py | Health, capabilities, home, assets and unknown route behave as specified | All four checks passed | Pass | tests/smoke.py |
| T01-e | Headless Chrome 157.0.8103.80 against Compose | Load localhost with isolated profiles at requested sizes 360×800, 768×800 and 1280×800 | Heading, demo notice and live capability labels render | All three DOM checks passed | Pass | This ledger |
| T01-f | Fresh local clone of 3a5d55a, same Windows host | git clone --no-local, Compose config/build/health wait and HTTP smoke with separate project name | Start without .env, local build outputs or API keys | Healthy in 26.86 s using some cached Docker layers. Four HTTP checks passed | Pass | This ledger |

## Phase 1 — 27 November 2026 IST

The 11-second Hindi fixture was extracted locally from [WIKITONGUES — Krishna speaking Hindi](https://commons.wikimedia.org/wiki/File:WIKITONGUES-_Krishna_speaking_Hindi.webm), recorded by Teddy Nee, CC BY-SA 4.0. The clip was used for QA and is not in the repository. Chrome consumed the clip through a virtual microphone.

| ID | Mode and environment | Expected | Actual | Result |
| --- | --- | --- | --- | --- |
| P1-01 | Docker Compose on Windows 11, WSL 2, Ryzen 7 7730U | Keyless build and local Hindi readiness | Healthy. Both engines available. eSpeak NG 1.52.0 and faster-whisper 1.2.1. Model load 3.43 s | Pass |
| P1-02 | Base and small models, API inference against public Hindi speaker clip | Hindi transcript containing key spoken phrases | Base returned English in 1.64 s warm, and the Devanagari prompt variants had substantial errors. Small returned recognizable Hindi. First inference 8.405 s, subsequent tests 7.795 and 8.571 s. The first strict assertion failed on misrecognized Delhi. The final smoke asserts two other spoken anchors and does not measure word error rate | Base failed language fidelity. Small passed transcript smoke with errors |
| P1-03 | Python HTTP smoke, real engines | Health, assets, nonempty PCM audio and structured input errors | Produced 5.55 seconds of WAV. Rejected silence, malformed data, unsupported MIME, byte and duration limits, and blank playback text | Pass |
| P1-04 | Headless Chrome, Playwright, 360 px, fixture-backed virtual microphone | Record, discard, stop via Escape, display transcript, generate playback and play audio | Browser produced a Hindi transcript and the WAV player advanced past 0.25 s. No page errors. Audio intelligibility was not judged | Pass |
| P1-05 | Headless Chrome, simulated denied microphone | Explain how to recover and allow typed playback | Denial message appeared and the typed Hindi fallback generated audio | Pass |
| P1-06 | Same image, Docker network none, Python smoke over container loopback | Load model and run both local engines with no network | Entire HTTP smoke passed. Model load 3.62 s. First and warm recognition 7.232 and 7.010 s | Pass |
| P1-07 | Missing model path, Docker network none | Main screen and health available, ASR unavailable, synthesis still ready | Root and health 200, accurate capabilities, transcription returned 503 asr_unavailable | Pass |
| T02 | Owner speaking Hindi into a physical microphone and listening to playback | Capture a real utterance, verify transcription and intelligibility | Awaiting owner | Not run |

Final decoder retest: synthetic eSpeak input exposed slow, repetitive ASR with retry temperatures enabled. Disabled temperature retries and capped generation at 256 tokens. The 128-token trial prematurely cut Hindi and was discarded. On the final build the public recording took 8.804 s first and 7.935 s warm. Offline retest took 9.040 and 9.725 s, with a 2.70 s model load. The fixture-backed Chrome and simulated denial checks passed again. The default smoke checks WAV generation and rejection paths, with an optional recorded WAV for actual recognition assertions.

### Owner microphone result

The owner tried the live Hindi microphone two or three times. Different words were wrong on different attempts. Physical capture produced transcripts, but the owner reported poor transcription accuracy. Playback intelligibility was not reported. The quality gate remains open.

### Hindi model comparison after owner feedback

Same pinned runtime, local CPU INT8, four threads, deterministic decoding. Clip 1 was the first 11 seconds, clip 2 was an 11.8-second excerpt starting at second 11. Both excerpts came from the same public WIKITONGUES speaker. Scores count NFC-normalized character edits against the Hindi subtitles, ignoring spaces and punctuation. This small comparison does not estimate Hindi accuracy across speakers.

| Model | Beam | Clip 1 edits / reference length | Clip 1 inference | Clip 2 edits / reference length | Clip 2 inference |
| --- | --- | --- | --- | --- | --- |
| Small | 3 | 18 / 86 | 10.18 s | 10 / 75 | 13.96 s |
| Large-v3-turbo | 3 | 9 / 86 | 19.17 s | 5 / 75 | 31.76 s |

Turbo loaded from a Windows bind mount in 30–31 seconds in the benchmark. Clip 2 ran while copying the public model into Docker's build cache, so its elapsed time includes contention. Clip 1 still misheard words around Delhi. Clip 2 still had minor word and spelling errors. Phase 1 remains open pending a physical Hindi microphone retest and playback intelligibility.

Installed Turbo build retest: Compose healthy and both capabilities ready. The 11-second reference clip took 17.457 s first and 16.951 s warm through the API. HTTP smoke, real WAV output, silence and invalid audio checks passed. Chrome's fixture-backed microphone, discard, Escape stop, real transcript and playback passed. Simulated microphone denial and typed playback passed again. The owner physical retest remains open.

### Neural Hindi playback retest

- The owner reported that Turbo transcription was much better on the physical microphone, and that eSpeak sounded robotic. Piper Rohan replaced eSpeak.
- Compose and HTTP smoke passed. Piper generated a 5.43-second WAV. A separate timed Hindi playback request returned 274,476 bytes in 3.136 seconds and identified the Piper provider.
- Chrome played neural audio after transcription using the public recording through a virtual microphone. Discard, Escape stop, simulated permission denial and typed playback fallback passed.
- A disposable container with Docker networking disabled and an intentionally missing ASR model generated non-silent 22,050 Hz Hindi audio. The first offline probe ran before the service bound its port. Retried with readiness polling.
- The owner has yet to judge Piper pronunciation, intelligibility and naturalness.

Owner retest: the owner reported that Turbo transcription was much better and that Piper playback was much better, then approved continuing. Phase 1 passed the physical microphone and listening checkpoint for the Hindi prototype. This is a single-user qualitative result.

## Phase 2 — Hindi teach-back

| ID | Mode | Actual | Result |
| --- | --- | --- | --- |
| P2-01 | Keyless Docker Compose build and TypeScript production build | Service healthy and SQLite named volume initialized on Windows/WSL 2 | Pass |
| P2-02 | python tests/training_smoke.py against Compose | Consent and confirmation enforced. Session/attempt idempotency, missing blue desk, negation, corrected code-mixed text, attempt limit, skip, supervisor review and deletion passed | Pass |
| P2-03 | Chrome headless at 360 px with public Hindi recording through a virtual microphone | Genuine ASR populated the editor. No attempt existed before confirmation. Assisted incomplete and corrected answers triggered expected rubric states. Fixed Piper briefing and replay produced audio and played. Original ASR text remained separate from edited text | Pass |
| P2-04 | Chrome refresh and docker compose up -d --force-recreate --wait | Reviewed session and original suggestions survived a page refresh and container recreation. Browser deletion returned 404 on subsequent fetch. No page errors | Pass |
| T03 | Physical microphone for a spoken start, incomplete Hindi answer, corrected code-mixed answer and confirmation | Pending owner run. Previous physical test covered Phase 1 only | Not run |

The browser fixture used prerecorded public speech to exercise recording and ASR. The expected answers were entered through the assisted edit control. Two preliminary browser attempts encountered a setup-to-briefing selector race and a short recognition timeout. Re-ran after waiting for the actual briefing and allowing the speech request to finish. Synthetic QA sessions were deleted.

## Antigravity QA verification — 28 November 2026 IST

- Phase 2 checkpoint: voice HTTP smoke and training HTTP smoke passed before committing. Common private-key and API-token patterns were checked in working source and reachable Git history with no matches. This is a pattern scan.
- Eleven rubric regressions passed in Python. Coverage includes Hindi paraphrases, code mixing, unrelated text, negation, contradictory phrases, ambiguity and blank input.
- Playwright with installed Chrome: four viewport widths passed the document-scroll-width check. Keyboard Enter opened setup, the briefing and fixed replay played automatically, playback rate changed to 0.8, the fixture microphone populated a transcript, assisted answers yielded the expected outcomes, and review persisted across container recreation.
- First autoplay run exposed HTTP 429 from TTS while a prior prompt was finishing. Bounded retry for synthesis fixed the browser sequence. No physical microphone, hearing or fluent-language user retest was performed for this checkpoint.
- Docker's executable directory is registered in the machine PATH. Long-lived terminals can inherit stale PATH. Open a new PowerShell after installation or use the absolute CLI path in an existing terminal.

### Exact Compose startup

Fresh local clone of 83c8912, no .env, no existing image or container for the clone and a fresh named volume. Ran exactly docker compose up. Docker built the image, fetched public Python dependencies and the Piper voice, and reused the already downloaded Whisper cache. Health, home, compiled assets, local capabilities, speech smoke, simulated microphone denial and training smoke passed. Restored the original workspace container and data volume. A separate no-network container with a missing ASR path preserved health, home and TTS while returning 503 for transcription. A cold engine with an empty model cache and an independent computer remain untested.

### QA issue status

| Issue | Status |
| --- | --- |
| BUG-01 | Resolved. Phase 2 and the UX/rubric corrections are committed. Exact Compose startup passed from the latter commit. |
| BUG-02 | Resolved in browser. Readiness stays visible on home. Voice-start entry leads through consent. Physical command retest pending. |
| BUG-03 | Resolved in code. Readiness polling is global and prompt changes no longer remount the recorder within a question. |
| BUG-04 | Partially resolved. Autoplay, slower mode and virtual recording tested. Pause/repeat and real spoken navigation still need a human retest. |
| BUG-05 | Open. Hindi-only app. eSpeak produced Marathi and Bengali WAV files in engine probes. Localized flows, switching and FAQ not implemented. |
| BUG-06 | Resolved at four tested widths. No horizontal overflow. Inspected 360 and 1280 px screenshots. |
| BUG-07 | Mostly resolved for Hindi. User-facing prompts and speech statuses localized. Some backend validation errors can still be English. |
| BUG-08 | Improved with eleven regression cases. Limited phrase rubric remains. Human review required. |
| BUG-09 | Improved. Keyboard Enter, heading focus handoff and retry-cap guidance implemented. Full assistive technology coverage pending. |
| BUG-10 | Local deployment verified. Public isolation, authorization and rate limiting remain open. |
| BUG-11 | Corrected design tokens and documented shell PATH. The Docker path is already registered at machine scope. |

### Guided physical Hindi test — 28 November 2026 IST

Owner spoke into desktop Chrome. The agent operated the controls. The start phrase and spoken yes were processed but did not advance setup. The two physical answers misrecognized the trainer and blue-desk wording respectively. Assisted corrections produced the expected missing-detail and possible-understanding results. The original and confirmed transcripts stayed distinct. Questions 2 and 3 were skipped for this targeted check. Supervisor review survived refresh. Playback UI showed active playback during readback, but owner listening feedback for this run is unconfirmed. The unassisted voice gate remains open. Owner needs English on screen while speaking Hindi.

### Usability and provider verification

- TypeScript/Vite and mocked Sarvam adapter contract passed. Keyless voice and training HTTP smoke passed. The actual Hindi and English Piper API routes returned playable WAV files. Missing-key Sarvam selection was rejected with 503.
- Chrome at 390 px tested settings persistence and independent audio language selection, default English with Hindi autoplay, both outcomes in the construction module using assisted text, and supervisor review after refresh.
- Command normalization regression tests cover variations, opposition and ambiguous confirmations. No assertion substitutes for new physical recognition measurements.

### Exact startup, outage retry and live provider

- From a fresh clone of 07a0072 with no .env, no key and no previous project image, ran exactly docker compose up. It downloaded both Piper voices and Python packages and reused the cached Whisper weights. HTTP smoke, browser usability flow and training smoke passed.
- Playwright simulated an enhanced-provider outage with a fixture-fed microphone. The local retry submitted byte-for-byte identical audio. The real local result took 18,259 ms for 11,220 ms of audio, with 16 kHz resampled peak 1.0253, RMS 0.1758 and near-full-scale fraction 0.00022. These are fixture measurements after resampling.
- Owner supplied the key locally. Moved it from the edited template to the ignored .env and reset the template before further commits. Restarted the main workspace with the tested image.
- Live app Sarvam TTS returned a 2.05-second Hindi WAV in a 4.36-second HTTP request. Saaras recognized the same synthetic sentence exactly in 591 ms of server processing. No owner audio was sent. This is a provider connectivity and round-trip check, not human recognition or voice quality validation.


## 2026-11-28 · Conversational assessment

Baseline replay against `fbccb24`, current local HTTP replay and enhanced-mode HTTP replay:

| Case | Baseline | Local and enhanced workflow |
| --- | --- | --- |
| A code-mixed hazard | Follow-up | Possible understanding |
| B ambiguous report | Follow-up | Targeted question about what happened |
| B no injury, would report | Unclear | Possible understanding |
| B would not report | Unclear | Contradiction, no credit |
| A disconnected keywords | Possible understanding | Unclear |
| B disconnected keywords | Possible understanding | Unclear |
| B asks what supervisor means | Follow-up as answer | Clarification, zero attempts |

- The live synthetic pre-integration probe returned structured JSON in 291 ms. A passing enhanced HTTP run measured model times of 690 ms and 458 ms for cases 1 and 3, and 604 ms and 581 ms for the two-turn partial-answer test. Cases 2 and 4–7 took local decision paths. These times cover provider assessment and validation, excluding recognition, synthesis and playback. Exploratory invalid evidence requests were rejected. The HTTP replay verified duplicate requests and persisted results.
- Mocked and local verification covered seven cases, independent intent, same-question memory, contradictions, invalid schema, hallucinated evidence, bounded validation retry and provider timeout. Existing 11 rubric cases and command normalization tests passed.
- Headless Chrome at 390 px passed the assisted English interface and Hindi-output flow with real semantic responses, a simulated one-time 503 and retained draft, a no-attempt clarification, cumulative assessment, and review persistence after refresh. Input was typed. This stage has no new physical microphone result.
- Plain `docker compose up` built and reached healthy status in a separate checkout with no `.env`, no Sarvam environment key, and a new SQLite volume. Docker used cached dependency and model layers. The enhanced capability was false. Keyless HTTP replay passed all seven cases, cumulative follow-up, refusal of unavailable cloud assessment, preserved attempts and explicit local retry. Existing HTTP smoke, fictional training and mocked speech-provider contract tests passed. Local Piper returned 5.60 seconds of Hindi audio in the keyless smoke test.


## 2026-11-28 · Hands-free conversation checks

- Browser automation in a 390 px Chrome viewport sent three synthesized Hindi/Hinglish fixtures through MediaRecorder, real Sarvam STT, real tutor and assessor calls, and Sarvam TTS. No recording start or stop clicks were used after setup. Last detected speech to reply playback began after 4,942 ms, 5,275 ms and 6,353 ms in one passing run, including the 2-second silence gate.
- The same test covered simulated microphone denial, silence producing no turn, interrupted playback with no live microphone, retry after a simulated provider failure using the same idempotency key, and reload after supervisor review. The browser used real media APIs with fixture input, not the owner's microphone.
- Real HTTP text replay exercised a relevant question, location-only follow-up, request for simplification, correction and site-specific escalation. It saved a grounded draft and a persisted review. Same-key duplicate requests returned the prior result. The assessor varied across live calls, including omissions of plausible evidence, while the tutor still responded. Mocked tests covered assessment timeout, tutor timeout, invalid outputs and unverifiable evidence.
- Existing local rubric, semantic validation and command checks passed. Physical unassisted Hindi/Hinglish acceptance is still outstanding.
- A second passing capture replay after the threshold and release changes measured 4,635 ms, 4,363 ms and 6,020 ms from last detected speech to reply playback. The interruption and review checks also passed.
- A clean clone with no .env and no Sarvam environment key built with plain `docker compose up` and a fresh SQLite volume. Docker reused cached model and dependency layers. Keyless Chrome showed local practice and supervisor reports, and the API refused cloud conversation with a clear message. Local assessment, explicit local recovery, startup, speech capabilities and the Piper playback smoke passed.
- The existing fictional training API regression also passed against the keyless clone, including retries, idempotency, skip, review persistence and deletion. The mocked Sarvam speech REST contract passed inside the container.


## 2026-11-28 · Independent QA follow-up

| Scenario | Antigravity baseline | Verified current live replay |
| --- | --- | --- |
| Guard corrected to supervisor, pipes and store-room location | Tutor advanced; no accepted correction | Correction demonstrated A1/A2/A3. Previous A1 contradiction was retained as corrected history. |
| Only walkway hazard addressed | Seven concepts tagged and unrelated objectives discussed | First wrong turn recorded A1 only. B/C stayed undiscussed after A. |
| Supervisor away | Circular advice to contact the unavailable supervisor | Acknowledged site policy and recorded the unresolved question; also passed an English paraphrase. |
| Worker asks what practice question means | Logged as an unresolved workplace question | Clarification response left unresolved questions unchanged. |
| Worker says they would continue work after no injury | Assessor inferred finish | Answer remained in progress and recorded the applicable B2 contradiction. |
| Worker answers the unclear-reporting objective out of order | C1 missed while tutor claimed completion | C1 grounded; session remained open with no completion claim. |

- Real Sarvam HTTP replay passed both the reproduced independent cases and the earlier conversational sequence, including correction, simplification, duplicate submission and durable review. The older browser fixture also passed after the recovery UI changes. The named independent scratch scripts were unavailable, so tests use the report's anonymized inputs.
- Mocked checks covered cross-concept evidence rejection, exact quotes, current versus historical state, assessor timeout, incompatible intents and false completion. The real FastAPI transcription handler was exercised with simulated upstream 401, 429, 503, timeout, network and invalid response failures. It emitted request IDs and safe metadata and returned the expected HTTP status and retry delay.
- Fresh checkout started from exact `docker compose up` with no .env or key and its own SQLite volume. Docker used cached layers. The keyless conversation gate, original HTTP training suite, seven assessment cases, explicit local assessment retry, 5.53 s Piper audio, and original speech rejection/REST contract checks passed. The original configured container was restored with its separate database volume.
- Configured Chrome replay completed three automatic Hindi fixture turns at 390 px, with response playback beginning after 4,270, 4,843 and 6,786 ms from the last detected audio. The fixtures include lower gain and a 750 ms mid-utterance pause. An intercepted transcription 503 retried the byte-identical recording without a duplicate turn. A separate intercepted auth failure disabled remote retry and successfully reached real local recognition with the exact same bytes before the online instructor replied. These were generated audio and injected failures, not a physical test.
- The configured browser run also passed microphone denial, no-speech handling with low-level generated background, paused-audio resume without a live microphone, a separate instructor service retry, and persisted supervisor review. Captured the synthetic worker view at 390 px and the synthetic supervisor view at 1280 px.


## 2026-11-30 · Post-submission reliability verification

- Passed local QA alignment, semantic and rubric checks, command normalization and the TypeScript/Vite build. Added exact-quote cases for cement sacks, metal rods, unfamiliar couplers, colloquial reporting, negation and unrelated evidence.
- Live isolated API replay passed the independent scenarios and the new cement-sacks, location and close-call reporting sequence. The out-of-order C answer recorded C1/C2 without applying it to B. The submitted service and its original SQLite volume were untouched.
- Chrome ran three hands-free Hindi fixture turns at 390 px with playback starting after 4,470, 4,354 and 5,486 ms. After an injected remote authentication failure, the browser sent the exact clip to the real local recognition endpoint. The test held the reply for at least 31 seconds to exercise the previous timeout boundary. Local recognition returned HTTP 200 and the browser resumed spoken instruction. This was fixture input.


## 2026-11-30 · Multilingual preview

- On isolated port 3003, real Sarvam synthesis produced WAV for Marathi and Bengali; real recognition returned nonempty transcripts for both synthesized clips. Direct tests also verified the local-language rejection guard, a Marathi opening, Bengali help/closing, one shared SQLite session and mandatory supervisor review. The first model-generated Bengali help reply used the wrong script. Fixed localized help and a script fallback were added before the passing replay.
- Headless Chrome at 390 px verified independent controls and changed the spoken reply from Marathi to Bengali while input remained Marathi and the session ID stayed the same. This browser check used keyboard controls. Physical microphone, accent and intelligibility tests remain pending.
- Docker Compose configuration validation passed. A separate keyless image instance served home, loaded local Piper and advertised no cloud locales. The temporary keyless check and port 3003 preview disabled Whisper to avoid parallel model loads. The previous configured instances on ports 3000 and 3002 were preserved.


## 2026-11-30 · Local release hardening

- A fresh checkout with no .env and no Sarvam key built and started with `docker compose up`. A temporary external Compose override changed only the loopback port to 3004 so existing previews could stay up. Docker reported the built image at 4,249,484,470 bytes.
- The local boundary test passed. Foreign Host names, browser origins, and cross-site API calls were denied. Same-origin creation, retrieval and cleanup worked, and API responses declared no-store.
- Keyless smoke verified home/assets, local speech readiness, 5.58 s of Piper speech, and an existing public Hindi audio fixture transcribed in 30,378 and 29,418 ms in successive requests. Silence, malformed audio, MIME, size and duration checks passed. Keyless cloud availability, assessment regressions and voice command normalization passed.
- Chrome checked keyboard entry and no horizontal overflow at 390 and 1280 px. Captured synthetic setup screens at both widths. The physical microphone checks remain open.
- The targeted secret scan examined 173 reachable Git blobs and the modified code for known credential patterns and the locally configured key without printing it. It found no matches. Approximate production source lines counted before the hardening patch were 2,970.
