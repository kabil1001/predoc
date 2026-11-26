# Quickstart Run — Feature 002

**Date**: 2026-11-26 | **Stack**: local (Postgres 16, FastAPI, Vite), `PREDOC_SPEECH_PROVIDER=fake` (mocked STT), turn model **offline** (no `ANTHROPIC_API_KEY`) unless stated
**Commands**: `cd services/api && uv run pytest` (220 passed, 38 eval cases deselected) · `cd apps/patient-web && npx playwright test` (9 passed)

| Scenario | Result | Evidence |
|---|---|---|
| A — Hinglish chest pain, full interview to token | ✅ | E2E `interview_to_token.spec.ts` (real UI, Pixel 7, scripted speech): findings, chest pain first, Hindi captions, recap, token |
| B — Already-answered question skipped | ✅ | `002_us2_structured_detail.feature` "duration already stated"; `test_planner.py::test_answered_questions_are_skipped` |
| C — Pertinent negative captured | ✅ | `002_us2…` "No to a pertinent-negative question" (kind `negative`, linked to that turn) |
| D — Diagnosis question gets the fixed reply | ✅ | `002_us1…` scenario + E2E (fixed Hindi line, same question again) |
| E — Unclear answer escalation | ✅ | `test_unclear_escalation.py` (rephrase → tap options → `unclear`), tap answer accepted on attempt 2 |
| F — Dropped connection resumes | ✅ | `002_us3…` resume scenario; `test_idempotency_key_replays_without_new_turn` |
| G — Hard time limit, safety first | ✅ | `002_us3…` time-limit scenario: q08 → q09 → q11 → q15 → recap; unreached items `not_asked` |
| H — Adversarial / guardrail set | ⚠️ **Not run against Claude** | 16 cases in `evals/adversarial/cases.yaml`, gated by `pytest -m evals`; skipped without `ANTHROPIC_API_KEY`. The guardrails themselves pass with a scripted model (whitelist, condition filter, fixed lines, refusal fallback) in `tests/api/test_turns.py` |
| I — Medicine question fixed reply, recorded | ✅ | `test_medicine_question_gets_fixed_reply_and_is_recorded` (`intents.asks_medicine` stored on the turn) |
| J — No speech recognition: tap mode | ✅ | E2E `tap_mode.spec.ts` (no MediaRecorder/getUserMedia → whole intake by tap → token) |
| K — Correct at recap, token survives reload | ✅ | E2E `interview_to_token.spec.ts` (correction → recap again → confirm → reload shows same token) |

**Performance (T069)**: production build, throttled ~1.6 Mbps / 150 ms RTT — page ready **1.5 s** (≤ 5 s), full intake **0.97 MB** (≤ 5 MB).

## Open before real patients
1. Run the AI evals with a key (`uv run pytest -m evals`): adversarial must be 100%, then record a baseline (T067).
2. Measure p90 reply latency with Sarvam + Claude on a staging stack (T068; target ≤ 2.5 s).
3. Native-speaker review of the 9 drafted languages (T072, `seed/guardrails/REVIEW.md`).
4. Offline turn model is dev-only: it doesn't translate (stores `[untranslated:<lang>]`), so production must run with `PREDOC_TURN_MODEL=claude`.
