# BolSuraksha | Start here

**Owner:** solo hackathon participant. **Deadline:** 30 November 2026, 23:59 IST; internal target 20:00 IST. Keep every submitted resource working through 2 December. This package is a specification, not a completed application or evidence of tests.

## Windows setup (owner)
1. Install/start Docker Desktop with Linux containers and WSL 2 enabled; install Git and a current browser (Chrome/Edge). Install or open Codex local CLI/IDE. Use the official installer/docs: https://github.com/openai/codex ; https://docs.docker.com/desktop/setup/install/windows-install/ . Do not install untrusted scripts. If already installed, reuse.
2. Open PowerShell and check `git --version`, `docker version`, `docker compose version`. The Docker server must respond. Confirm microphone works and allow the browser to access it when prompted. Do not expose Docker or microphone permissions globally.
3. Make a new empty project folder named `BolSuraksha`, extract the contents of this ZIP into it (AGENTS.md must be at the repository root), open it in Codex. Initialize Git if not already initialized. Do not reuse old application code: write original application code during the event. This kit is specification only.
4. Start a Codex session in the folder. Dictate the phase-0 prompt in PHASE_PROMPTS.md using Wispr Flow. Allow workspace edits and ordinary build/test commands; review commands that need network, system changes, publishing, credentials or destructive actions. Never approve unrestricted access just to speed up development.
5. At each phase, ask Codex to record evidence in `docs/BUILD_LOG.md` and `docs/TEST_RESULTS.md`, then commit a small verified checkpoint. Do not wait for the entire app before testing. If something fails, stop adding features; fix the gate or follow the documented contingency.
6. After core flows pass, open the same folder in Antigravity for independent read-only QA. Use the reviewer prompt in PHASE_PROMPTS.md. Do not run two editing agents concurrently; return fixes to Codex.
7. Create a new public GitHub repository only after checking for secrets, private data and licensing. Deploy the optional live demo only after local Docker success. Owner records and uploads the actual demo video and approves the final submission.

## Read order for agents
AGENTS.md → RULES.md → MASTER_PROMPT.md → PRODUCT.md → ARCHITECTURE.md → VOICE_ENGINE.md → DATA_API.md → DESIGN.md → TEST_PLAN.md → DEPLOYMENT.md → PRESENTATION.md → PHASE_PROMPTS.md. Read DECISIONS.md for sources and assumptions. Do not overwrite the original requirements; log changes with reasons.

## Timebox and priority
- Evening 27 Nov: environment, keyless startup, real mic round trip in Hindi, model speed measurement.
- 28 Nov: complete one real Hindi flow first, then Marathi and Bengali; review, persistence, keyless tests.
- 29 Nov: language and failure tests, independent QA, clean-clone test, optional deploy, deck and recording.
- 30 Nov: buffer, fix only critical defects, verify links, submit once before internal deadline.

If a feature is not verified, say so. If keyless ASR is slow, use a smaller local multilingual model or keep honest limited coverage; do not fake responses. No bonus is worth breaking mandatory deliverables.
