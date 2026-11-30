# BolSuraksha

A Hindi voice-first teach-back prototype for a fictional classroom orientation. Workers hear a briefing, speak and confirm answers, and receive fixed follow-up explanations. A supervisor reviews the record. The demo does not authorize work or provide real safety training.

## Docker startup

Use Docker Desktop or Docker Engine with Linux containers and Docker Compose. Run from the directory containing `docker-compose.yml`. The first build downloads public dependencies and about 1.62 GB of Whisper weights, plus the Piper Hindi voice. No `.env` or API keys are needed.

```powershell
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000) in Chrome or Edge. The home page opens while the local speech models load. An 11-second clip took about 17 seconds to transcribe in the Phase 1 tests.

## Try English controls with Hindi speech

1. Choose **Start a training session**. Select **Practice orientation · blue desk** for the regression scenario, or **Construction demo · report a hazard** for the illustrative module. Use a fictional worker code.
2. Give consent. Tap the mic and say **Abhyaas shuru karein**, then **Haan** to confirm. If a command is unclear, use the English buttons.
3. Listen to the briefing and say **Sawaal shuru karein**, or choose **Start questions**. Tap to speak, stop when finished, and listen to the transcript. Say **Haan** only if it is correct.
4. In the blue-desk module, try **Prashikshak se miloonga**, then **Neeli mez par trainer se miloonga** after the explanation. The first response leaves out the blue desk. Even a complete match requires human review.
5. Advance through or skip the remaining questions. Save the supervisor review and refresh to check persistence. Use **Delete session** to remove a test record.

Open the app directly on localhost to use the microphone. Raw audio is processed in memory and discarded. With consent, the named SQLite volume holds the confirmed text, any original machine transcript for that attempt, and review decisions. The local API rejects foreign browser origins and instructs browsers and proxies to leave its responses uncached. Device users share its supervisor database. See the [local release audit](docs/RELEASE_REVIEW.md) for hosting limits and third-party terms.

```powershell
python tests/smoke.py
python tests/training_smoke.py
python -m tests.rubric_smoke
docker compose down
```

`docker compose down` keeps the named data volume. See [test results](docs/TEST_RESULTS.md) for the fixture-based and physical microphone checks.

## Language preferences and enhanced speech

The app opens in English with Hindi speech input and output. Open **Language and supervisor settings** to change them separately. **Listen first** collapses the native-script transcript editor and keeps it available on demand. The settings are saved in this browser. Hindi and English local synthesis use Piper voices. The English and Hindi recognizers share the Whisper model, but an English human speech run is still pending.

### Optional Sarvam setup

1. Create an API key in the [Sarvam developer dashboard](https://indus.sarvam.ai/).
2. Next to docker-compose.yml, copy .env.example to .env if one does not exist. Open .env in a local editor, set SARVAM_API_KEY to your key, and save it. .env is Git-ignored. Keep the key out of chat and terminal command arguments.
3. Run docker compose up -d from that directory to apply the environment change. In **Language and supervisor settings**, select **Sarvam** only after the speaker agrees to send audio and spoken text to that provider.

Local mode remains the default. A failed enhanced transcription can be retried locally using the same clip in browser memory. Use **Supervisor speech check** to see raw results, measured latency, and 16 kHz resampled audio diagnostics. Its comparison button sends the same clip to the selected second provider. The test does not save a training answer.

The construction reporting scenario is illustrative. Its reference is [OSHA's construction safety program recommendations](https://www.osha.gov/sites/default/files/publications/OSHA3886.pdf). It has not undergone qualified review and is not a site procedure or certification. The blue-desk regression module remains selectable.


## Conversational assessment

The default local assessment works with the same Docker command and no secret key. On a system with the existing Sarvam key configured, open **Assessment settings** after starting questions. The separate opt-in sends the confirmed text, earlier confirmed answers to the same question, and the practice question, briefing and rubric to Sarvam. Speech provider selection is independent. If enhanced assessment is unavailable, retry the confirmed answer or choose **Use local assessment for this answer**. A failed assessment does not use an attempt.

The question stays visible through feedback. The worker can add a missing detail in a later answer to the same question. Clarification, requests to repeat, and requests to correct an answer do not use an assessment attempt when recognized. Every assessment goes to supervisor review.


## Hands-free conversation and learning reports

With a configured server-side Sarvam key, open the app, enter a practice worker code, consent and choose **Start conversation**. Keep the tab visible. After the opening plays, the browser listens and sends speech after a pause. The worker can ask a question or give a partial answer in their own words. Use **Pause**, **Repeat**, **Help**, or **End conversation** when wanted. Interface and speech language preferences remain separate. This enhanced flow uses Sarvam REST speech and chat. **Supervisor** contains diagnostics, silence timing and the local practice option.

At the end, choose **View learning record**. The draft separates demonstrated concepts and transcript excerpts from items to revisit, contradictions and unresolved questions. The supervisor can save a review or request follow-up. The app stores conversation text locally and sends the disclosed context to the provider. It does not persist raw microphone audio.

Without credentials, `docker compose up` still opens the original local practice backed by Faster-Whisper, Piper and phrase-based assessment. It does not offer cloud conversation.


## Marathi and Bengali conversation preview

With Sarvam configured, the hands-free conversation offers Marathi and Bengali beta input and output in **Language**. Choose speech input and spoken output separately. Switch between turns to keep the session and its evidence. **Repeat** plays the last response in its original language. Hindi and English remain available in local practice. The Marathi and Bengali preview uses the existing cloud provider; if it is unavailable, local practice remains available in Hindi and English. Native-speaker microphone acceptance is pending.

## Hosted demonstration

The Render Free blueprint builds `Dockerfile.cloud`. Set `SARVAM_API_KEY` in the Render dashboard as a secret environment variable and use the service’s HTTPS URL. The [public demo](https://bolsuraksha-demo.onrender.com/) requires the host to configure Sarvam. The service uses its own ephemeral SQLite database and browser-scoped demo records. Use sample worker codes only. Hindi/Hinglish and English are supported. Marathi and Bengali are beta. Render Free can sleep when idle and can clear the demo data on restart or redeployment. The hosted image requires Sarvam for conversation. Use root Docker Compose for local, keyless practice.

The public demo defaults to 360 upstream attempts per instance, configurable with `BOLSURAKSHA_DEMO_BUDGET` and expires after 24 hours per process start by default. For a fixed shutoff across restarts, set `BOLSURAKSHA_DEMO_EXPIRES_AT` to an absolute Unix timestamp and set a separate spend limit with your speech provider if available. The application is a training prototype and requires supervisor review. It cannot certify competence or authorize hazardous work.
