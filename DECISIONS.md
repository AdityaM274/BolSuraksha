# Decisions, assumptions and references

## Selected project
Round 1 approved idea: BolSuraksha, multilingual voice-first safety learning and comprehension assistant. Existing briefings are spoken; Round 2 focus is replacing written comprehension forms and manual training documentation with spoken teach-back. Users Hindi, Marathi, Bengali; shared supervisor device; approved training, clarification and human review. Round 1 impact proposed 100 workers across two Pune sites, illustrative scale 10,000 across 100 sites, +20pp comprehension and +15pp 7-day retention targets, 90% voice completion, 95% human agreement; none tested, no sites secured. The exact dashboard submissions are controlled by owner; compare to actual text if needed.

## Decisions made in this kit
- Codex lead, Antigravity independent reviewer. User operates real microphone and approves publishing. Single-container architecture over complex multi-service design for deadline reliability.
- Local CPU ASR + eSpeak, optional Sarvam. No paid API required; verified docs list capabilities but not accuracy on this device. Optional semantic engine not needed to demonstrate one core flow. Need first real spike and model benchmark. Keyless main screen is official; fully functional keyless flow is our higher target.
- Fictional mock orientation content rather than real hazardous procedures until qualified safety expert review. This deliberately limits claims and prevents misleading instruction. Three concept rubric, no safety certification, conservative uncertainty. Translations and fluent-speaker tests pending.
- Public live demo optional; no hosting service chosen yet, because hardware, budget, keys and capacity not known. No actual code or test results in kit. No customer interviews or competitor uniqueness guarantee.
- Sarvam runtime permission not explicitly confirmed; supplied rules do not forbid it. Follow new organizer constraints. Avoid unnecessary vendor lock-in and paid dependency.

## Verified official technical references (consult for actual implementation)
- Codex local agent: https://github.com/openai/codex and https://learn.chatgpt.com/docs/codex/cli
- Antigravity browser testing: https://antigravity.google/docs/ide/browser and https://antigravity.google/docs/getting-started
- faster-whisper multilingual CPU INT8 and PyAV: https://github.com/SYSTRAN/faster-whisper (model license/revision and exact dependencies must be checked)
- eSpeak NG languages: https://github.com/espeak-ng/espeak-ng/blob/master/docs/languages.md (verify distributed version installed)
- Sarvam STT and code-mixing: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/overview ; TTS: https://docs.sarvam.ai/api-reference/text-to-speech/convert ; model listing: https://docs.sarvam.ai/api/getting-started/models
- Event: https://hackos.scaler.com/wispr/ ; user supplied actual Round 2 dashboard rules in conversation. Do not invent additional rules or judging scores. For external market evidence, retrieve primary sources independently before final deck.
