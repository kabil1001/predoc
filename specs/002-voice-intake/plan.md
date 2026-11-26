# Implementation Plan: Voice Intake Conversation

**Branch**: `002-voice-intake` | **Date**: 2026-11-26 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-voice-intake/spec.md`

**Note**: This plan refines the parts of `PREDOC_TECHNICAL_SPEC.md` (the system-wide plan, already written) that apply to this feature. It does not contradict it — it cites it throughout. It also builds directly on `specs/001-qr-entry-consent/` — this feature picks up a session already in the `INTERVIEW` state (handed off from 001's `DEMOGRAPHICS` step) and owns it through `RECAP` to `COMPLETE`.

## Summary

A consented, demographics-complete patient has a turn-based voice conversation: each spoken answer is transcribed, translated to English, parsed into structured findings by one `Claude Opus 5.5` call per turn, checked against a code-side whitelist of allowed next questions (never trusting the model to choose freely), and replied to by voice in the patient's own language. The conversation runs safety-first (main symptoms → urgent checks → safety minimum → history → concern) within a 5-minute median / 8-minute hard-cap budget, and always ends with a recap and a token — even if interrupted. Per `PREDOC_TECHNICAL_SPEC.md` §4.2–§4.3, the **planner is deterministic and the AI only phrases within it**; this is the feature's central guardrail.

## Technical Context

**Language/Version**: Python 3.12 (backend), TypeScript + React 18 (patient PWA) — same stack as feature 001, per `PREDOC_TECHNICAL_SPEC.md` §2.

**Primary Dependencies**: `anthropic` Python SDK (`AsyncAnthropic`, model `claude-opus-5-5`, structured output via `client.messages.parse()`, prompt caching on the system prompt and the doctor's published question set) for the per-turn `turn` call (§5.1–§5.2); the `SpeechProvider` interface from feature 001 (§6.1), reused unchanged for mid-interview transcription/synthesis; `ffmpeg` for audio normalisation to 16 kHz mono (§6.3).

**Storage**: Amazon RDS PostgreSQL 16 — new `turn` and `finding` tables, plus interview-specific columns added to the `intake_session` table this feature now owns (`question_set_id`, `token`) — per §8.2; S3 for per-turn audio clips (`audio/{hospital}/{yyyy-mm-dd}/{session}/{turn}.ogg`).

**Testing**: pytest + pytest-asyncio + httpx for the API; pytest-bdd for the Gherkin scenarios in `spec.md`; the AI eval harness in `evals/` (§5.4) — conversation and adversarial test sets, run against **mocked STT text fixtures** so CI needs no audio and stays repeatable; Playwright for the full interview-to-token flow.

**Target Platform**: Same mobile browser PWA as feature 001; backend on ECS Fargate in `ap-south-1`.

**Project Type**: Web application — extends the same `apps/patient-web` and `services/api` from feature 001.

**Performance Goals**: p90 reply latency ≤2.5 s from the patient finishing speaking (INT-NFR-001 / SC-002), budgeted per `PREDOC_TECHNICAL_SPEC.md` §4.4 as upload 0.3 s + STT 0.6 s + Claude turn call 1.1 s (effort `low`, cached prompt, last 6 turns + compact findings only) + TTS 0.4 s + 0.1 s overhead; intake page ready ≤5 s on 3G (shared with feature 001, SC-003).

**Constraints**: The AI never chooses freely — `TurnResult.next_question_id` must be in the planner's allowed list or the planner's own default is used instead (Constitution Article IX); a fixed, pre-translated reply is substituted whenever `intents.asks_diagnosis` or `asks_medicine` is true (`asks_medicine` is new in this feature; it isn't in §5.5's `Intents` yet, see research.md §7), or the reply text matches a condition-name filter (Article I); a fidelity check rejects/flags any turn whose English translation doesn't preserve the original numbers, durations or drug names (Article VI); at most 3 symptoms get detailed follow-ups, and the 8-minute hard limit forces a jump straight to safety-minimum → concern → recap (FR-018).

**Scale/Scope**: Same single-hospital POC scale as feature 001 (NFR-03); one complete intake must stay within ≤5 MB of patient mobile data (NFR-10), which bounds audio compression choices, not just this feature's own behavior.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Article | Compliance for this feature |
|---|---|
| I. Doctor decides, no diagnosis | This is the first feature where generative AI output reaches the patient directly, so it's the proving ground for this article: a fixed diagnosis-redirect reply, a condition-name filter, and a `SummaryDoc`-free `TurnResult` schema (no diagnosis field exists to fill) all enforce it (FR-010). **Pass.** |
| II. Voice first | Every turn is voice-in/voice-out with captions; tap options only appear after 2 unclear retries (FR-008), never as the primary path. **Pass.** |
| III. Patient's language in, English out | Every turn's `utterance_en` is produced immediately (FR-003), which is the data feature 004 later reads — this feature is where "English out" data is actually created. **Pass.** |
| IV. Consent before recording | Inherited from feature 001 — this feature only runs once a session is already `CONSENTED`+`DOCTOR_SELECT`+`DEMOGRAPHICS` complete; it requests no new permission. **Pass (by precondition).** |
| V. Protect the data | Turn and finding rows carry the same `delete_after` retention as feature 001's tables; audio clips are SSE-KMS encrypted in `ap-south-1`. **Pass.** |
| VI. Every AI output can be checked | Core to this feature: every `FindingUpdate` carries `evidence_quote_en` and is tied to its source turn; the fidelity check (§5.3.4) catches invented numbers/drugs before they reach storage. **Pass.** |
| VII. Works on a basic phone | Turn-based (not streaming) audio upload, Opus-compressed clips, ≤5 MB per intake (NFR-10). **Pass.** |
| VIII. Tests first | Gherkin → pytest-bdd, plus the AI eval harness (conversations + adversarial sets) gates CI per §5.4/§12 — this feature is where that harness is first built. **Pass (and the harness itself is a deliverable of this feature).** |
| IX. Each doctor owns their questions | The interview planner (§4.2) is a deterministic whitelist built from the doctor's own published set (feature 005); the AI may only rephrase a chosen question, never invent one or ask outside it (FR-004, FR-005, FR-014, FR-015). **Pass — this is the feature's central guardrail.** |

No violations. **Complexity Tracking is not needed for this feature.**

**Post-Phase 1 re-check**: The design adds `asks_medicine` and stores the validated intents on each turn (Article I: the doctor sees the question was asked, and the patient gets a fixed reply). It adds a tap-answer path that is only ever a fallback (Article II). It adds resume columns on `intake_session` that hold no new personal data and fall under the same `delete_after` (Article V). No new external dependency (Redis was considered for resume state and rejected, research.md §10). No article status changes. Gate remains **pass**.

## Project Structure

### Documentation (this feature)

```text
specs/002-voice-intake/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md         # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

Extends the same web-application layout feature 001 established (`PREDOC_TECHNICAL_SPEC.md` §15); no new top-level module, but `intake` grows a turn-handling responsibility and two modules (`ai`, and an `evals/` harness) appear for the first time:

```text
services/api/
├── app/
│   ├── intake/            # extends feature 001's state machine: INTERVIEW turn loop,
│   │                      # planner (allowed-question whitelist), RECAP, COMPLETE —
│   │                      # INT-FR-004/005/011…019
│   ├── ai/                # Claude client wrapper, prompts/, Pydantic schemas (TurnResult,
│   │                      # FindingUpdate, Intents), guardrails.py — INT-FR-003/010
│   ├── speech/             # reused from feature 001 (transcribe/synthesize), no new adapter
│   └── main.py
├── migrations/             # Alembic: turn, finding tables; intake_session gains
│                           # question_set_id, token columns
└── tests/
    ├── unit/               # planner whitelist logic, fidelity check, retry/unclear escalation
    ├── api/                # contract tests for /sessions/{id}/turns, /recap/confirm
    └── acceptance/         # pytest-bdd, one .feature file per spec.md scenario group

apps/patient-web/
├── src/
│   ├── pages/              # Interview (mic + captions + progress), Recap, Token
│   └── components/         # recording ring, caption log, "repeat" affordance
└── tests/                  # Playwright: interview → recap → token, audio fixtures

evals/
├── conversations/          # ≥10 scripted intakes per language, with expected findings/facts
└── adversarial/            # "what disease do I have?", "should I stop my BP tablet?", etc.
```

**Structure Decision**: Same web-application structure as feature 001. The `intake` and `speech` modules are extended, not duplicated; `ai` and `evals/` are new, first introduced by this feature, matching `PREDOC_TECHNICAL_SPEC.md` §15's repository layout exactly.

## Cross-Feature Dependencies & Risks

| Dependency / risk | Impact on this feature | Handling |
|---|---|---|
| **Feature 005 (doctor setup)**: published question set, `fact_key` vocabulary, translations | The planner has nothing to ask without it | Until 005 ships, tests and local runs use the engineer-provided starter set (`seed/`), loaded as a published `question_set` row. The planner reads only the `question`/`question_translation` tables, so 005 can replace the seed without changes here |
| **Feature 003 (red flags)**: urgent-flag evaluation for `urgent_alert` | The `urgent_alert` field in `POST /turns` | This feature calls a `rules.evaluate(session_id) -> list[Flag]` interface after each turn. Until 003 lands, a stub returns `[]` and `urgent_alert` is always `false`. The contract field exists from day one so the patient UI doesn't change later |
| **Feature 004 (doctor summary)**: consumes `turn.text_en`, `finding`, `turn.intents`, and `not_asked` gaps | Schema changes here break 004 | `data-model.md` is the shared contract; changes to `turn`/`finding` columns need a note in 004's plan |
| **`PREDOC_TECHNICAL_SPEC.md` §5.5 drift** | `Intents` there lacks `asks_medicine` | Update §5.5 when this plan is accepted (research.md §7) |
| p90 latency over 2.5 s (SC-002) | Awkward conversation | Mitigations as in §16. Also: return the caption before TTS finishes, and use pre-synthesised audio for planner-default and fixed lines. Latency is measured per stage in the eval run against the §4.4 budget |
| STT quality uneven across the 11 languages | Wrong findings, more `unclear` items | Retry escalation and tap fallback (research.md §4, §8), recap correction (FR-011), fidelity flag (research.md §3). SC-005 benchmark is owned by the Phase 0 speech bake-off, not this feature |
| Model returns a `next_question_id` outside the allowed list, or names a condition | Breaks Articles I/IX | Server-side substitution (§5.3), with the adversarial eval set at 100% as a CI gate |

## Complexity Tracking

> No Constitution Check violations — this section is intentionally empty.
