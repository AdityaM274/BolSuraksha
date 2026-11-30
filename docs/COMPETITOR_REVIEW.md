# Competitor review and scale roadmap

Public product pages, documentation and repositories were reviewed on 30 November 2026. Vendor claims below were not independently tested. No competitor microphone sessions were run.

| Reference | What the official source describes | Original improvement for BolSuraksha |
| --- | --- | --- |
| [ibirAi](https://www.ibirai.com/en) | Spoken answers and reporting by worker, crew and topic. Lessons open through Telegram, with WhatsApp reminders. Its reported participation figures are vendor evidence and some dashboard images are concepts. | Give supervisors a queue of concepts that need another check, with a short evidence excerpt and review state. |
| [Make It Home / Daniel](https://askdaniel.app/) | Advertises hands-free English/Spanish toolbox talks, scheduled material and saved training records. | Keep the worker flow short. Let a supervisor assign a refresher after reviewing a result. |
| [POLLE Safety](https://www.upehs.com/free-safety-software/) | Lists curated English and seven Indian-language toolbox talks, quick and full formats, and QR or link entry. | Create supervisor-approved regional packs with a shared glossary. Add scoped invitations after access controls. |
| [LAAVO](https://laavo-lp.miichisoft.com/en) | Describes voice dialogue in Japanese, Vietnamese and English, scenarios by site, and permissions for site rules. | Version site instructions and rubrics. Adjust follow-up depth to worker experience. |
| [Perso Interactive](https://interactive.perso.ai/en/) | Highlights mobile and tablet voice learning in a construction case study. | Verify the worker path on shared, inexpensive phones and tablets. |
| [Quantum Build AI](https://www.quantumbuild.ai/) | Describes translating existing briefings, back-translation, and learning evidence. | Link each translated lesson to an approved source, revision and regional reviewer. |
| [Yoodli](https://support.yoodli.ai/en/articles/11824812-how-to-create-a-program) and [Geedle](https://geedle.com/en/ai-roleplay/) | Document rubric-driven practice and transcript-linked feedback. Yoodli documents human approval and Geedle advertises separate coached and scored modes. | Record coached practice separately from assessed teach-back. Keep rubric-level evidence and the human decision visible. |

## Build order

1. **Single-site pilot.** Complete the physical Hindi/Hinglish run and native-speaker Marathi/Bengali checks. Use synthetic records until access controls and consent are agreed. Have a qualified reviewer approve the content and translations. Measure completion without assistance, false passes, missed evidence and repeat attempts.
2. **Supervisor follow-up.** Add a queue for unresolved concepts and qualified questions. Each item should show an evidence excerpt, rubric version, uncertainty and reviewer action. Use the existing evidence decisions in `backend/instructor.py` and persistence in `backend/training.py`.
3. **Controlled multi-site use.** Add identities and worker/reviewer/admin roles, isolation by organization and site, scoped invitations, retention and deletion rules, and provider quotas. Prove that two sites cannot see each other's records before a pilot.
4. **Voice transport evaluation.** Preserve capture, playback and same-clip fallback in `frontend/src/Conversation.tsx`. Test streaming separately only if field data shows a material latency or turn-taking problem. Forward finalized, idempotent turns to the existing assessment. Compare median and p95 end-of-speech to first audio, cuts during pauses, echo, duplicate turns, code-mixed evidence, degraded-network recovery and provider costs.

Defer avatars, biometrics, GPS and leaderboards. Keep qualified review and the prohibition on certifying competence or authorizing hazardous work.

## Technical references

- The [Sarvam tutor guide](https://docs.sarvam.ai/api/cookbook/example-voice-agents/tutor-agent) recommends auto-detection for mixed speech, while the [Sarvam demo bot](https://github.com/pipecat-ai/sarvam-demo/blob/main/server/bot.py) reports using explicit Hindi code-mix after losing Hindi with auto-detection. Compare both settings against BolSuraksha's own examples and consented speech.
- [Pipecat](https://github.com/pipecat-ai/pipecat) is BSD-2-Clause, the [Sarvam cookbook](https://github.com/sarvamai/sarvam-ai-cookbook) is Apache-2.0, and [Live Voice Tutor](https://github.com/oyekamal/live-voice-tutor) and [Euron Open VoiceOS](https://github.com/euron-sde-team/euron-open-voice-os) list MIT. These are useful for transport, latency and privacy patterns. Euron documents a scripted language model in its keyless demo.
- No explicit license was found in the [Pipecat Sarvam demo](https://github.com/pipecat-ai/sarvam-demo) or [AI Voice Tutor](https://github.com/kameshpoc/AI-Voice-Tutor). No third-party code, assets or interface were incorporated.
