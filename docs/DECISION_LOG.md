# Decision log

## 27 November 2026 IST — Phase 0

- **Keep the existing foundation.** The supplied scaffold already serves the compiled React UI and health/capabilities endpoints from FastAPI. Preserve the single same-origin runtime and loopback port mapping.
- **Use the participant dashboard deadline for planning.** The pasted dashboard lists Round 2 as 27–30 November, and the kit records 30 November, 23:59 IST. The public landing page lists 29 November for submission and says round-specific rules are released with each round. Treat the dashboard schedule as working guidance from the supplied evidence and recheck the live participant dashboard before submission. The account-only page was not independently verified. [Official event page](https://hackos.scaler.com/wispr/)
- **Prioritize one genuine learning loop.** BolSuraksha extends the Round 1 idea in Inclusive education. On a shared device, a worker hears a fictional briefing, explains it aloud, confirms the transcript and receives fixed feedback. A supervisor reviews the record. Local keyless Hindi is the first speech benchmark. Marathi and Bengali remain subject to real tests. Wispr Flow is for dictating development prompts. Sarvam runtime approval remains unconfirmed. See [product](../PRODUCT.md) and [rules](../RULES.md).
- **Record native and container results separately.** Native startup verifies application behavior while Docker is unavailable. The Compose gate stays open. PHASE_PROMPTS.md requires owner approval for system software installation and a verified checkpoint before committing.

- **Installation approval.** The owner authorized installing Docker Desktop and other software needed for BolSuraksha without asking for separate approval.

## Phase 1 decisions

- Use faster-whisper 1.2.1 with the local multilingual large-v3-turbo model, CPU INT8 and beam size 3. Base returned English on the speaker fixture. Small returned Hindi with frequent word errors, including on the owner microphone test. Turbo halved the normalized character edits on two excerpts from the same speaker but increased latency. Pin the conversion revision and SHA-256 in Dockerfile. [MIT weights](https://huggingface.co/dropbox-dash/faster-whisper-large-v3-turbo)
- eSpeak NG generates Hindi speech locally. The application accepts Hindi only during this spike. Marathi and Bengali are later acceptance tests. [eSpeak NG language list](https://github.com/espeak-ng/espeak-ng/blob/master/docs/languages.md)
- The Phase 1 transcription endpoint takes a bounded binary body with the recording MIME type. This lets the API reject oversized uploads without writing raw audio to disk. Add session metadata and reconcile the request format with DATA_API.md when implementing the first session flow.

- Replaced eSpeak playback with a local Piper Rohan checkpoint. Piper is GPL-3.0 and the pinned upstream model card records training on IIT Madras Hindi Mono Male. Keep the model card and dataset attribution with the image. [Piper runtime](https://github.com/OHF-Voice/piper1-gpl), [Rohan model card](https://huggingface.co/rhasspy/piper-voices/blob/5ec43b186ef915a195d3ddbcfd9916e76c503c3f/hi/hi_IN/rohan/medium/MODEL_CARD), [IIT Madras dataset terms](https://www.iitm.ac.in/donlab/indictts/downloads/license.pdf).

## Phase 2 — Hindi teach-back

- Keep one fixed fictional module in source and persist each session and its nested attempts and review as one SQLite record. A named volume survives container recreation, and immediate SQLite transactions serialize edits. The fixed module version is recorded on each session.
- Local supervisor access is limited to the loopback Compose service. Records are removable. Public authentication and per-visitor isolation are release work.
- A conservative phrase rubric labels possible understanding, follow-up or uncertainty. Negation and listed contradictions take precedence. Suggested results, confirmed text, original ASR text when present and supervisor review are stored separately. No generated safety advice or automatic clearance.
- The Hindi slice uses the Phase 1 binary speech endpoint, a local advance endpoint and a single spoken briefing. Further locales, mid-session switches and dedicated clarification records are outside this slice.

- Preserve keyless Hindi while evaluating other voices. The installed eSpeak engine produced Marathi and Bengali audio, but the team has no validated end-to-end language results. Sarvam is a candidate for a separately verified enhanced mode. [eSpeak language list](https://github.com/espeak-ng/espeak-ng/blob/master/docs/languages.md), [Sarvam models](https://docs.sarvam.ai/api/getting-started/models)

- English reading stays independent of speech input and output. Keep native transcript text authoritative for review; listen-first is the immediate alternative to reading Devanagari. Roman Hindi is deferred pending a reliable transliteration path.
- Sarvam uses Saaras v4 for short speech requests and Bulbul v3 for synthesis. The provider reports whether credentials are configured, never their value. Local playback uses Piper Rohan for Hindi and Lessac for English. [Sarvam STT](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe), [Sarvam TTS](https://docs.sarvam.ai/api-reference/text-to-speech/convert), [Lessac model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD)
- The construction example focuses on reporting conditions and close calls. OSHA guidance informed the example and does not indicate compliance or approval for use at a specific site. [Construction guidance](https://www.osha.gov/sites/default/files/publications/OSHA3886.pdf)


## 2026-11-28 · Conversational assessment

- Use the optional Sarvam Token Factory Chat Completions endpoint with `sarvam-105b-conversations`, authenticated only by the existing server environment. Local assessment remains the default. Use a separate per-session opt-in for confirmed transcripts and same-question context. [Sarvam chat completions](https://docs.sarvam.ai/api-reference/chat/chat-completions-v1)
- Validate fixed rubric labels, intent, exact quotations and source turn. If evidence validation fails, try one additional bounded request. Reject invalid results and keep the worker's draft available for explicit recovery. Keep raw model conclusions separate from effective evidence and supervisor review.
- Handle clear no-credit fragments, explicit contradictions and recognized clarification requests locally. Treat an ambiguous reference about whom or what to report as a targeted follow-up. For construction Question 1, a generic walkway reference alone does not locate the hazard.
- Carry forward grounded same-question evidence when the worker supplies a missing detail. Explicit corrections reset the evidence window. Prefer localized rubric prompts for actionable worker feedback. The model never controls SQLite writes or certification.
- Read the session snapshot before the external call. Lock only to revalidate and write, and resolve matching idempotency keys before writing. An external error leaves the session unchanged.


## 2026-11-28 · Hands-free worker conversation

- Keep Sarvam REST. After explicit consent and start, the browser opens capture only after playback completes. A 2.0-second default silence window, optional 2.5 seconds, 19-second recording limit and 14-second initial inactivity limit bound each turn. Pause, end, hidden tab and consent withdrawal stop capture. Microphone audio is transient.
- Ask Sarvam for natural speech separately from structured learning observations. The backend owns evidence validation, idempotency, conversation limits and the review state. It records quotes only when present in the current utterance. Model calls precede the SQLite write lock. A timeout in assessment can still yield an instructor reply, with the draft flagged for review.
- Finish produces a supervisor draft from persisted turns rather than requesting a free-form AI summary. Credentials remain server-side. The report remains an illustrative learning record requiring a human decision. Keyless mode uses the earlier microphone-driven practice.


## 2026-11-28 · Review decisions

- Keep the existing Sarvam Tutor and Assessor. Use a single backend evidence merge for spoken progression and persistence. Answer, correction and uncertain turns get a focused follow-up from effective evidence. Tutor explanations remain available for questions and simpler wording. A formal end requires an explicit stop request or the session cap.
- Require a quote to demonstrate the proposed concept, in addition to existing exact transcript grounding. A location quote alone cannot support recipient or hazard. The reporting pattern covers only clear affirmative examples. Preserve historical turns and report current contradictions separately from resolved ones.
- Distinguish upstream and local speech failures with privacy-safe metadata. The existing clip can be retried with a bounded count, respecting rate-limit delays, or explicitly sent to local recognition. Online instruction still requires Sarvam.
- Use explicit microphone sensitivity rather than assuming the first 300 ms is silent. Retain the configurable pause window and existing microphone release rules. Recover playback interruptions at the same audio position when the browser supports resuming.


## 2026-11-30 · Reliability follow-up

- Accept evidence for more real material descriptions and explicit close-call reporting paraphrases. Require current-turn quotes and keep location-only, questions, negation and out-of-order process answers from crediting unrelated concepts.
- Allow up to 60 seconds for explicit local recognition and keep the existing 29-second remote limit. Provide a local processing state and localized timeout recovery. Preserve the same retry recording and user cancellation.


## 2026-11-30 · Multilingual scope

- Reuse existing Saaras v4 recognition, Bulbul v3 playback and the authoritative assessment and review workflow. Offer beta locales in configured cloud conversation. Restrict local recognition and same-recording fallback to the existing Hindi/English support. Use fixed translated practice prompts so deterministic progression cannot silently revert to Hindi.


## 2026-11-30 · Scope for a larger release

- Keep the shared localhost installation keyless. A loopback/browser request boundary is defense in depth and is insufficient for a hosted deployment. Prove site and role isolation, retention and quotas before introducing invitations or remote supervisor access.
- Build supervisor follow-up around the existing grounded evidence and human review. Review regional and site-specific content before a pilot. Consider a streaming transport only if measured field limitations justify it.
