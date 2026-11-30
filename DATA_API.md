# Minimal data schema and API contract

SQLite with foreign keys, transaction boundaries and migration/seed idempotency. Use UUIDs. ISO timestamps UTC (display IST/local). Synthetic IDs only in public demo. No raw audio saved. Keep worker answers/transcripts only with consent; otherwise retain minimal assessment state or allow deletion. Keep local records scoped; public demo must use per-session access tokens/cookies and expiration or isolated ephemeral browser storage, not expose all records.

Tables (adapt field names if documented): `modules(id, version, title, demo_only, content_json, rubric_json)`; `sessions(id, module_id, module_version, worker_alias, locale, consent, status, created_at, updated_at)`; `attempts(id, session_id, concept_id, attempt_no, provider, asr_text_nullable, confirmed_text_nullable, confirmed, suggestion, evidence_json, created_at)`; `reviews(id, session_id, attempt_id_nullable, reviewer_alias, outcome, note, created_at)`; `clarifications(id, session_id, question_text_nullable, state, created_at)`. Unique session/concept/attempt or idempotency key. Preserve original machine suggestion and reviewer changes. Separate local supervisor history from live visitor history. Do not persist audio or secrets. Delete cascades, reset demo explicit.

API (same-origin `/api`):
- GET `/health`: status, version; no secrets. GET `/capabilities`: ASR/TTS available, model status, locales, mode, limitations.
- GET `/modules`: only reviewed fictional content metadata; GET `/modules/{id}?locale=hi-IN`: fixed briefing/question text, version.
- POST `/sessions`: module, worker alias, locale, consent, idempotency key. GET `/sessions/{id}`: own record. GET `/sessions`: local supervisor history or own live session only. PATCH `/sessions/{id}`: valid state/locale. DELETE `/sessions/{id}`: consent/deletion.
- POST `/speech/transcribe`: multipart audio, locale hint and session ID; returns transcript, detected/hinted language, provider, quality flags, request ID; 400 invalid input, 413 too large, 429 capacity, 503 model unavailable. Avoid logging transcript/audio.
- POST `/speech/synthesize`: locale, text or fixed prompt ID, speed; returns playable audio; length cap; do not expose arbitrary paid TTS to public without strict quotas.
- POST `/sessions/{id}/attempts`: concept ID, confirmed transcript, confirmation flag, idempotency key; reject unconfirmed/no consent; server validates session and concept. Return structured `{suggestion, matched, missing, reason, next_action, human_review_required:true}`. No score certifies worker.
- POST `/sessions/{id}/clarifications`: unresolved question; POST `/sessions/{id}/reviews`: note and outcome; validate ownership and record previous decision. GET `/sessions/{id}/export` optional, only owned data.

Error contract `{error:{code,message,retryable}}`, localized UI maps known codes, no secret exceptions. Abort stale requests; user can cancel and retry. Add tests for missing keys, invalid state, duplicate idempotency, malformed audio, cross-session access and DB persistence. Never expose provider error bodies containing credentials.
