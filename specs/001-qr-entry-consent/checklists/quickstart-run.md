# Quickstart Run — Feature 001

**Date**: 2026-11-26 | **Stack**: local (Postgres 16, FastAPI on :8010, Vite on :5183, `PREDOC_SPEECH_PROVIDER=fake`)
**Commands**: `cd services/api && uv run pytest` (128 passed) · `cd apps/patient-web && npx playwright test` (6 passed)

| Scenario | Result | Evidence |
|---|---|---|
| A — Happy path: scan, consent, typed doctor search, demographics | ✅ Pass | E2E `001_full_entry.spec.ts` test 1 (Pixel 7 emulation, Hindi): no login, consent caption, mic not requested before consent, "Dr. Rajesh Mehta · कमरा 14", read-back, `status = DEMOGRAPHICS`, resumes after reload |
| B — Decline consent | ✅ Pass | E2E test 2; acceptance `001_start_intake.feature` "Declining consent" (no audio stored, consent row `given=false`, nothing else stored) |
| C — Doctor chosen by voice | ⚠️ Pass via API only | `test_doctor_voice_match.py`: 21 spoken variants (incl. mispronunciations and Devanagari/Bengali/Tamil/Kannada script) all surface the right doctor in the top 3. **Not** exercised in the browser: the fake speech provider can't transcribe real microphone audio. Needs a Sarvam key and a manual device test |
| D — Doctor not known | ✅ Pass | E2E test 4 (Tamil); acceptance "I don't know" and FR-017 zero-eligible scenarios |
| E — Expired session | ✅ Pass via API | `test_session_resume.py::test_expired_session_410`, acceptance "previous day" scenario. UI handles 410 → "scan again" screen (not separately E2E-tested) |
| F — Caregiver for a minor | ✅ Pass | E2E test 3 (questions addressed to the caregiver); acceptance `001_caregiver.feature` (infant age 0.42, "Answered by: mother") |

## Open items found during the run

1. **Consent by voice vs Article IV** — FR-002/§4.1 detect language from speech *before* consent, and research.md §4 allows voice consent, but Article IV and T060 forbid any mic request before consent. The patient app is therefore tap-only until consent (tiles with spoken names, Yes/No buttons); the API still supports audio for language/speaker/consent. Needs a spec decision.
2. **Non-English/Hindi prompt text** (9 languages) is machine-drafted and flagged `needs_review` in `seed/prompts/*.json`.
3. **Spoken numbers** are parsed for English and Hindi (words) and all 11 scripts (digits). Other languages' number *words* fall back to the number pad.
4. **Prompt audio** isn't pre-synthesised yet (no Sarvam key); the app falls back to browser speech synthesis.
