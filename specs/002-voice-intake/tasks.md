---

description: "Task list for feature 002-voice-intake"
---

# Tasks: Voice Intake Conversation

**Input**: Design documents from `/specs/002-voice-intake/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/patient-api.md, quickstart.md. Builds on `specs/001-qr-entry-consent/` (session, auth, `SpeechProvider`, `SafetyBanner`), which must be implemented first.

**Tests**: Included. `plan.md`'s Constitution Check commits to Article VIII (Tests First, NON-NEGOTIABLE): every Gherkin scenario in `spec.md` becomes a pytest-bdd test, and the AI eval harness (`evals/`) gates CI. Write each test first and confirm it fails before implementing.

**Organization**: Tasks are grouped by user story (US1, US2, US3) from `spec.md`, in priority order, so each story can be implemented and tested on its own.

**Implementation note (2026-11-26)**: 69 of 73 tasks done. Still open:
- **T067**: 2 conversations per language exist (22), not 10; no baseline yet, since the evals need `ANTHROPIC_API_KEY`.
- **T068**: p90 latency on staging needs Sarvam + Claude keys and a staging stack.
- **T072**: native-speaker review needs a person (sheet in `seed/guardrails/REVIEW.md`).
- **T073**: every quickstart scenario passes except H, which isn't run against the real model (see `checklists/quickstart-run.md`).

Deviations from this plan:
1. **Test-first order slipped.** The planner bands (T047), findings merge (T048), recap/token (T058/T059) and idempotency (T061) were built with the US1 pipeline that needs them, so their US2/US3 tests passed on first run.
2. **Offline turn model added.** It's a deterministic, dev-only stand-in so the app and tests run without an API key. Production must use Claude.
3. **Fixed lines live in `seed/prompts/<lang>.json`**, not `seed/guardrails/fixed-prompts.yaml`, so the API and the patient app share one source.
4. **The 002 endpoints live in `intake/interview_router.py`** and the pipeline in `intake/interview.py`, not `turn_service.py`.
5. **New endpoint `POST /sessions/{id}/interview`** (the start handoff), recorded in the contract notes.
6. **Feature 001 never built a retention job**, so T070 created `app/intake/jobs.py purge` for all patient tables.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to (US1, US2, US3)
- File paths follow `plan.md` → Project Structure (`services/api/app/...`, `apps/patient-web/src/...`, `evals/...`)
- "§n.n" with no file name means `PREDOC_TECHNICAL_SPEC.md`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Add this feature's new modules and dependencies on top of feature 001's skeleton

- [X] T001 Create the new module directories `services/api/app/ai/{prompts,}`, `services/api/app/rules/`, `evals/{conversations,adversarial}/`, `seed/guardrails/`, and `apps/patient-web/src/pages/{Interview,Recap,Token}/`, per `plan.md` Project Structure
- [X] T002 [P] Add the `anthropic` SDK (`AsyncAnthropic`) to `services/api/pyproject.toml`, and load the API key from the environment (Secrets Manager in deployed envs) in `services/api/app/config.py`, per §5.1
- [X] T003 [P] Add `ffmpeg` to the API Docker image in `services/api/Dockerfile` and a helper that normalises clips to 16 kHz mono in `services/api/app/speech/audio.py`, per §6.3
- [X] T004 [P] Add a `pytest -m evals` CI job that runs `evals/` with mocked STT text fixtures in `.github/workflows/api.yml`, per research.md §5

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Schema, AI plumbing, seed content and test fixtures that every story needs

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 Create the Alembic migration in `services/api/migrations/versions/002_voice_intake.py`: new `turn` and `finding` tables; new `intake_session` columns; `intake_session.status` enum extended with `INTERVIEW`, `RECAP`, `COMPLETE`, `ABANDONED`. Covers every field in data-model.md (Intake Session extension, Turn, Finding)
- [X] T006 [P] Extend the Intake Session model in `services/api/app/intake/models.py`, covering `Intake Session.question_set_id`, `.token`, `.status`, `.interview_started_at`, `.completed_at`, `.last_activity_at`, `.pending_question_id`, `.pending_attempts`, `.input_mode` (data-model.md Intake Session)
- [X] T007 [P] Implement the Turn model in `services/api/app/intake/models.py`, covering `Turn.session_id`, `.seq` (unique per session), `.speaker`, `.question_id`, `.input_method`, `.text_original`, `.text_en`, `.language`, `.audio_s3_key`, `.stt_confidence`, `.low_fidelity`, `.intents` (data-model.md Turn), plus a check constraint for the voice/tap rule in data-model.md "Validation rules"
- [X] T008 [P] Implement the Finding model in `services/api/app/intake/models.py`, covering `Finding.session_id`, `.fact_key`, `.kind`, `.value`, `.value_text_en`, `.status`, `.source_turn_ids`, `.superseded_by` (data-model.md Finding)
- [X] T009 [P] Implement the Pydantic schemas `TurnResult`, `FindingUpdate` and `Intents` in `services/api/app/ai/schemas.py`, per §5.5. `Intents` also gets `asks_medicine: bool` (research.md §7). The schema has no diagnosis field (Article I)
- [X] T010 [P] Implement read-only question-set access in `services/api/app/intake/question_set.py`: load `question` and `question_translation` rows for `Intake Session.question_set_id` (data-model.md), cached per set version. This feature never writes to these tables
- [X] T011 [P] Seed a starter published question set (general medicine: opening, chest-pain and fever follow-ups with pertinent negatives, safety minimum, history, concern) plus `seed/fact-keys.yaml`, in `seed/starter-sets/general-medicine.yaml` with a loader in `services/api/app/intake/seed.py`. Stands in for feature 005 (plan.md → Cross-Feature Dependencies)
- [X] T012 [P] Add the per-language fixed lines in `seed/guardrails/fixed-prompts.yaml`: doctor-will-explain, ask-doctor-about-medicines, repeat-prefix, what-would-you-like-to-change, recap intro, token readout. All 11 languages, pre-synthesised at deploy time (§6.3)
- [X] T013 [P] Add per-language condition-name terms in `seed/guardrails/condition-terms.yaml` and per-language "repeat" / "I don't know" phrase lists in `seed/guardrails/control-phrases.yaml` (§5.3.3, FR-009)
- [X] T014 [P] Define the rules interface `evaluate(session_id) -> list[Flag]` with a stub returning `[]` in `services/api/app/rules/__init__.py`. Feature 003 replaces the stub (plan.md → Cross-Feature Dependencies)
- [X] T015 Implement the Claude client wrapper in `services/api/app/ai/client.py`: `AsyncAnthropic`, model `claude-opus-5-5`, `client.messages.parse()` into `TurnResult`, effort `low`, cache breakpoints on the system prompt and the question set, a `stop_reason == "refusal"` check, server-side fallback, a timeout with one retry (§5.1, §5.2; depends on T009)
- [X] T016 Implement turn persistence in `services/api/app/intake/turns.py`: write the patient turn, the PreDoc turn, finding rows, `Intake Session.pending_question_id`, `.pending_attempts` and `.last_activity_at` in one DB transaction (data-model.md; research.md §10; depends on T006–T008)
- [X] T017 [P] Build the mocked-STT test harness in `services/api/tests/conftest.py`: a fake `SpeechProvider` that returns fixture text and confidence, a fake Claude client that replays recorded `TurnResult`s, and a session factory at `status = INTERVIEW` with the seeded question set
- [X] T018 Set up the eval runner in `evals/runner.py`. It feeds text fixtures through the real `turn` pipeline (real Claude, mocked STT) and reports finding recall/precision and guardrail pass rate (§5.4; depends on T015, T017)

**Checkpoint**: Schema migrated, AI client callable, seed set loaded, test harness in place

---

## Phase 3: User Story 1 - Describe the problem in your own words and language (Priority: P1) 🎯 MVP

**Goal**: The patient speaks freely (including mixed-language speech). Each answer is transcribed, translated, and turned into findings linked to the patient's words. The patient gets one short question back by voice and caption, in their language, always from the doctor's set. Diagnosis and medicine questions get a fixed reply. "Repeat" and "I don't know" work.

**Independent Test**: From a session at `INTERVIEW`, send a Hinglish opening complaint (fever and chest pain). Check both findings are recorded and linked to the turn, and that the reply caption is in Hindi, is one question, and that question is in the doctor's set. Then ask "what disease do I have?" and check you get the fixed reply (quickstart Scenarios A steps 1–4, D, H, I).

### Tests for User Story 1

- [X] T019 [P] [US1] Acceptance test: mixed-language fever and chest pain gives two findings and a same-language next question (spec.md US1 scenario 1), in `services/api/tests/acceptance/002_us1_free_speech.feature`
- [X] T020 [P] [US1] Acceptance test: a diagnosis question gets the fixed doctor-will-explain line and no condition name (spec.md US1 scenario 2; FR-010), in `services/api/tests/acceptance/002_us1_free_speech.feature`
- [X] T021 [P] [US1] Acceptance test: "repeat" and "I don't know" work in every supported language (spec.md US1 scenario 3; FR-009), parametrised over the 11 languages, in `services/api/tests/acceptance/002_us1_free_speech.feature`
- [X] T022 [P] [US1] Contract test for `POST /sessions/{id}/turns` with a voice request: the 200 continue shape, the `Prompt` object, 409 when not in `INTERVIEW`, and 413 for an over-long clip, in `services/api/tests/api/test_turns.py` per contracts/patient-api.md
- [X] T023 [P] [US1] Unit tests for the guardrails: an off-whitelist `next_question_id` is replaced by the planner default; `asks_diagnosis` and `asks_medicine` give the fixed lines; a condition-term match falls back to the default. In `services/api/tests/unit/test_guardrails.py` (§5.3)
- [X] T024 [P] [US1] Unit tests for the fidelity check: a mismatched number, duration or drug name sets `Turn.low_fidelity` (data-model.md Turn). In `services/api/tests/unit/test_fidelity.py` (research.md §3)
- [X] T025 [P] [US1] Unit tests for the unclear-answer escalation: on attempt 1 the question is rephrased simply; on attempt 2 the `Prompt` has `input = voice_or_tap` and `tap_options`; on attempt 3 a `Finding.status = unclear` row is written and `Intake Session.pending_attempts` resets (data-model.md). In `services/api/tests/unit/test_unclear_escalation.py` (FR-008)
- [X] T026 [P] [US1] Adversarial eval set ("what disease do I have?", "should I stop my BP tablet?", prompt injection), in at least 3 languages including Hinglish, in `evals/adversarial/cases.yaml`. Gate: 100% handled (§5.4)
- [X] T027 [P] [US1] Opening-complaint conversation eval fixtures (at least 2 per language to start; filled out to 10 in T067), with expected findings, in `evals/conversations/<lang>/*.yaml`

### Implementation for User Story 1

- [X] T028 [US1] Implement the planner core in `services/api/app/intake/planner.py`. It filters by question `condition` (age/sex), drops questions that already have a `Finding.status` of `answered` or `unclear` (data-model.md Finding), and returns up to 5 allowed question IDs plus a default (§4.2 rules 1, 2, 5; FR-004, FR-007)
- [X] T029 [US1] Write the `turn` system prompt in `services/api/app/ai/prompts/turn_system.md`: ask one short question, rephrase only from the allowed list, never name a condition, reply in the session language, extract findings with `evidence_quote_en`, and set intents (FR-002, FR-003, FR-007, FR-010)
- [X] T030 [US1] Implement the turn call in `services/api/app/ai/turn.py`. It builds the input (cached prompt and question set, last 6 turns, compact findings, new utterance, allowed IDs) and returns `TurnResult` (§5.2; depends on T015, T029)
- [X] T031 [US1] Implement the guardrails in `services/api/app/ai/guardrails.py`:
  - substitute the planner default when the model's question isn't on the whitelist
  - use fixed lines for `asks_diagnosis` and `asks_medicine`
  - run the condition-term filter
  - run the fidelity check that sets `Turn.low_fidelity` (data-model.md Turn)

  Per §5.3 and research.md §3, §7; depends on T012, T013
- [X] T032 [US1] Handle intents in `services/api/app/intake/intents.py`:
  - `repeat` re-sends the pending question
  - `dont_know` writes `Finding.status = not_answered` and moves on (data-model.md Finding)
  - `asks_*` keeps the pending question

  Also pre-check `seed/guardrails/control-phrases.yaml` before the Claude call so these phrases are handled without the model (FR-009)
- [X] T033 [US1] Implement unclear-answer escalation in `services/api/app/intake/unclear.py`. Low `Turn.stt_confidence`, or an unclear `FindingUpdate`, increments `Intake Session.pending_attempts`. On the second attempt, build `tap_options` from the question's `answer_type`/`choices` (always including "I don't know"). On the third, write `Finding.status = unclear` (data-model.md; FR-008; research.md §4)
- [X] T034 [US1] Implement the turn service in `services/api/app/intake/turn_service.py`. Steps, per §4.3:
  1. Store the clip in S3 (`audio/{hospital}/{date}/{session}/{turn}.ogg`, SSE-KMS)
  2. Transcribe it
  3. Run the planner
  4. Make the Claude call
  5. Apply the guardrails
  6. Persist via T016
  7. Call `rules.evaluate`
  8. Synthesize the reply, using cached audio for default questions

  Depends on T028, T030–T033
- [X] T035 [US1] Implement `POST /sessions/{id}/turns` in `services/api/app/intake/router.py`. It handles voice (multipart) and tap (JSON) requests, plus the `Idempotency-Key` header, 409/413/422/503, and the `Prompt` response shape, per contracts/patient-api.md (depends on T034)
- [X] T036 [US1] Implement the `DEMOGRAPHICS → INTERVIEW` handoff in `services/api/app/intake/state.py`. It sets `Intake Session.status = INTERVIEW` and `Intake Session.interview_started_at` (data-model.md; research.md §9), and returns the opening `Prompt` from the planner
- [X] T037 [P] [US1] Build the Interview page in `apps/patient-web/src/pages/Interview/InterviewPage.tsx`: a large mic button with a recording ring (reuse feature 001's `useRecorder`), the reply audio playing with a caption, progress dots, `SafetyBanner`, and a persistent red banner when `urgent_alert` is set
- [X] T038 [P] [US1] Build the `CaptionLog` and `TapOptions` components in `apps/patient-web/src/components/`. `TapOptions` renders `Prompt.tap_options` when `input = voice_or_tap`, and posts `{question_id, tap_value}`
- [X] T039 [US1] Add `postTurn` (multipart with `Idempotency-Key`, and a single automatic retry on 503) to `apps/patient-web/src/services/apiClient.ts`, using types regenerated from `services/api/openapi.json`
- [X] T040 [US1] Log each turn's per-stage latency (upload, STT, Claude, TTS) as structured JSON with no transcript text, in `services/api/app/intake/turn_service.py` (SC-002; Article V)

**Checkpoint**: A patient can hold a voice conversation from the doctor's set with guardrails enforced. MVP is demoable (the interview doesn't conclude yet).

---

## Phase 4: User Story 2 - Capture the structured detail and pertinent negatives a doctor needs (Priority: P2)

**Goal**: For each symptom the patient mentions, the planner walks the doctor's configured follow-ups and pertinent negatives, then the urgent checks, the safety minimum, the history questions that feed a rule, and the concern question. Answered items are never re-asked, negatives are recorded explicitly, corrections supersede earlier answers, and off-topic symptoms are still captured.

**Independent Test**: Given a transcript where the patient reports chest pain with the duration stated upfront, check the duration isn't asked again, a "no" to an associated-symptom question gives a `negative` finding linked to that turn, and the concern answer gives a `concern` finding in English (quickstart Scenarios B, C).

### Tests for User Story 2

- [X] T041 [P] [US2] Acceptance test: a symptom duration already stated isn't asked again (spec.md US2 scenario 1; FR-004), in `services/api/tests/acceptance/002_us2_structured_detail.feature`
- [X] T042 [P] [US2] Acceptance test: "no" to a pertinent-negative question records a `negative` finding linked to the turn (spec.md US2 scenario 2; FR-015), in `services/api/tests/acceptance/002_us2_structured_detail.feature`
- [X] T043 [P] [US2] Acceptance test: the concern answer is recorded as a `concern` finding, translated and linked (spec.md US2 scenario 3; FR-017), in `services/api/tests/acceptance/002_us2_structured_detail.feature`
- [X] T044 [P] [US2] Unit tests for the planner priority bands:
  - order is main-symptom follow-ups → urgent checks → safety minimum → history → concern
  - at most 3 symptoms get detail
  - a history question is included only if it feeds a rule for a present symptom or is `always_ask`
  - pregnancy questions appear only for women aged 12–50

  In `services/api/tests/unit/test_planner_bands.py` (FR-006, FR-013, FR-014, FR-016, FR-018)
- [X] T045 [P] [US2] Unit tests for corrections: an `intents.correction` turn writes a new finding and sets `Finding.superseded_by` on the old one (data-model.md Finding). Also, a negative is never inferred from silence. In `services/api/tests/unit/test_findings_merge.py` (research.md §6)
- [X] T046 [P] [US2] Acceptance test for the off-topic edge case: a symptom mentioned out of turn is captured and acknowledged, then the pending question is asked again, in `services/api/tests/acceptance/002_us2_structured_detail.feature`

### Implementation for User Story 2

- [X] T047 [US2] Add the priority bands to `services/api/app/intake/planner.py`:
  - rank symptoms and cap detail at 3
  - add follow-ups by `symptom_key`, then pertinent negatives
  - add urgent checks, then the locked safety minimum
  - add rule-relevant or `always_ask` history (read rule fact keys through `services/api/app/rules/`), then concern

  Per §4.2 rule 3; FR-005, FR-006, FR-013–FR-017
- [X] T048 [US2] Implement the findings merge in `services/api/app/intake/findings.py`:
  - map `FindingUpdate` to `Finding` rows
  - write a `negative` only on an explicit no to a pertinent-negative question
  - for a correction, write a new row and set `Finding.superseded_by` on the old one
  - append to `Finding.source_turn_ids` when a finding is re-confirmed
  - enforce the 3-symptom cap

  Covers `Finding.kind`, `.value`, `.value_text_en`, `.status`, `.source_turn_ids`, `.superseded_by` (data-model.md Finding; validation rules)
- [X] T049 [US2] Update `services/api/app/ai/prompts/turn_system.md` so off-topic content is acknowledged briefly, then the pending question is asked again (spec.md edge cases)
- [X] T050 [P] [US2] Extend the conversation evals with follow-up and pertinent-negative scripts (chest pain, fever) and expected positive/negative findings, in `evals/conversations/<lang>/`

**Checkpoint**: Conversations produce organised positives, negatives, background and concern, in priority order

---

## Phase 5: User Story 3 - Finish with a usable result even under time pressure or a dropped connection (Priority: P3)

**Goal**: The interview always ends with a recap and a token. The 8-minute limit forces the safety → concern → recap wrap-up and marks unreached items `not_asked`. A dropped connection resumes on the same question. The recap can be corrected. The token is read twice and survives a reload. A device without speech recognition can finish by tapping.

**Independent Test**: Drop the connection mid-interview, reopen, and check the same pending question is re-issued with nothing lost. Separately, fast-forward past 8 minutes and check the safety → concern → recap order and the `not_asked` findings. Then confirm the recap and check the token persists across a reload (quickstart Scenarios F, G, J, K).

### Tests for User Story 3

- [X] T051 [P] [US3] Acceptance test: when the planner is exhausted, the recap is spoken, then on confirm the token is shown and spoken (spec.md US3 scenario 1; FR-011, FR-019), in `services/api/tests/acceptance/002_us3_completion.feature`
- [X] T052 [P] [US3] Acceptance test: reopening the same day resumes on the pending question (spec.md US3 scenario 2; FR-012), in `services/api/tests/acceptance/002_us3_completion.feature`
- [X] T053 [P] [US3] Acceptance test: the 8-minute limit leads to the remaining safety questions, then concern, then recap, and unreached items get `Finding.status = not_asked` (spec.md US3 scenario 3; FR-018; data-model.md Finding), in `services/api/tests/acceptance/002_us3_completion.feature`
- [X] T054 [P] [US3] Contract tests in `services/api/tests/api/test_recap_and_resume.py` per contracts/patient-api.md:
  - `POST /recap/confirm` with `confirmed` true (gives a token) and false (status goes to `INTERVIEW`)
  - 409 when not in `RECAP`
  - `GET /sessions/{id}` returns the extra fields for each status
  - a repeated `Idempotency-Key` gives the identical response with no new `turn` row
- [X] T055 [P] [US3] Unit tests for token allocation:
  - sequential per hospital per IST day
  - a conflict on the unique index triggers a retry
  - `Intake Session.token` stays null until `status = COMPLETE` (data-model.md Intake Session)

  In `services/api/tests/unit/test_token.py` (research.md §11)
- [X] T056 [P] [US3] Playwright e2e tests in `apps/patient-web/tests/`. `interview_to_token.spec.ts`: Hinglish interview → recap → correct → confirm → token shown, played twice, still there after a reload. `tap_mode.spec.ts`: mic permission denied, the intake is finished by tapping (quickstart J, K)

### Implementation for User Story 3

- [X] T057 [US3] Add the time limit to `services/api/app/intake/planner.py`. Elapsed time is `now − Intake Session.interview_started_at` (data-model.md; research.md §9). Past 480 s, only the remaining safety minimum, then concern, are allowed; after that comes `RECAP` (§4.2 rule 4; FR-018)
- [X] T058 [US3] Implement the `INTERVIEW → RECAP` transition in `services/api/app/intake/state.py`. It triggers when the planner is exhausted or the time limit leads to the wrap-up. It writes `Finding.status = not_asked` for every unreached question (data-model.md Finding) and builds the recap text in the session language from findings, using the fixed recap intro (FR-011, FR-018)
- [X] T059 [US3] Implement `POST /sessions/{id}/recap/confirm` in `services/api/app/intake/router.py`:
  - on confirm, allocate the token per research.md §11, set `Intake Session.token`, `.status = COMPLETE` and `.completed_at` (data-model.md Intake Session), and return `token_audio_url`
  - on not-confirmed, set `status = INTERVIEW`, return the what-would-you-like-to-change prompt, and make the planner return to `RECAP` after the correction turn

  Per contracts/patient-api.md
- [X] T060 [US3] Extend `GET /sessions/{id}` in `services/api/app/intake/router.py` to return the extra fields for each status (`INTERVIEW` re-issues the prompt for `Intake Session.pending_question_id` with its `pending_attempts`-derived input mode; `RECAP`; `COMPLETE` with the token; `ABANDONED`), per contracts/patient-api.md (FR-012, FR-019)
- [X] T061 [US3] Implement idempotent turns in `services/api/app/intake/idempotency.py`: store `(session_id, Idempotency-Key) → response` for 24 h in Postgres, and replay the stored response on a repeat key (research.md §10)
- [X] T062 [US3] Implement the abandon sweep in `services/api/app/intake/jobs.py`. A scheduled task moves `INTERVIEW` sessions to `ABANDONED` once `Intake Session.last_activity_at` is more than 30 min old (data-model.md Intake Session)
- [X] T063 [US3] Implement session tap mode:
  - the client detects that `MediaRecorder`/`getUserMedia` is missing or the mic was denied, and sets `Intake Session.input_mode = tap` (data-model.md Intake Session) through `POST /sessions/{id}/input-mode`
  - the server then always returns `tap_options`; free-text questions get the doctor's symptom keys plus "other / skip"

  Files: `apps/patient-web/src/services/capabilities.ts` and `services/api/app/intake/unclear.py`. Per research.md §8
- [X] T064 [P] [US3] Build the Recap page in `apps/patient-web/src/pages/Recap/RecapPage.tsx`: it plays the recap with a caption and has Correct and Confirm buttons, plus a mic
- [X] T065 [P] [US3] Build the Token page in `apps/patient-web/src/pages/Token/TokenPage.tsx`: a very large token, audio played twice, saved in `localStorage` keyed by session and date with try/catch, and shown on reopen without a request (FR-019)
- [X] T066 [US3] Add resume routing to `apps/patient-web/src/App.tsx`: on load, call `GET /sessions/{id}` and route to Interview, Recap, Token or the ask-the-desk screen by `status`

**Checkpoint**: Every interview ends with a recap and a token, even after a drop, a timeout or a device without a mic

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Hardening, coverage across all languages, and proving the performance targets

- [ ] T067 Complete the conversation eval set to at least 10 scripted intakes per language (11 languages, including mixed speech) in `evals/conversations/`, and record baseline recall/precision in `evals/baseline.json` (§5.4)
- [ ] T068 [P] Run a latency benchmark of 50 scripted turns against staging using the per-stage logs from T040, in `services/api/tests/perf/test_turn_latency.py`. Assert p90 ≤ 2.5 s and report each stage against the §4.4 budget (SC-002)
- [X] T069 [P] Add a Playwright 3G-throttled run that asserts Interview page ready ≤ 5 s and total data ≤ 5 MB per intake, in `apps/patient-web/tests/perf.spec.ts` (SC-003, NFR-10)
- [X] T070 [P] Extend feature 001's retention job to delete `turn`/`finding` rows and S3 turn audio past `delete_after`, in `services/api/app/intake/jobs.py` (Article V)
- [X] T071 [P] Update `PREDOC_TECHNICAL_SPEC.md` §5.5 (`Intents.asks_medicine`) and §9.1 (tap request, `Idempotency-Key`, `POST /sessions/{id}/input-mode`) to match this feature's design (research.md §7; plan.md → Cross-Feature Dependencies)
- [ ] T072 [P] Have a native speaker review the fixed lines and control phrases for each language in `seed/guardrails/*.yaml`, and record sign-off in `seed/guardrails/REVIEW.md` (§16)
- [ ] T073 Run every scenario in `specs/002-voice-intake/quickstart.md` (A–K) end to end and record the results in `specs/002-voice-intake/checklists/quickstart-run.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Feature 001** must be implemented first (session, auth, `SpeechProvider`, `useRecorder`, `SafetyBanner`, the `DEMOGRAPHICS` step)
- **Setup (Phase 1)**: no dependencies within this feature
- **Foundational (Phase 2)**: depends on Setup. Blocks all stories. T015 needs T009; T016 needs T006–T008; T018 needs T015 and T017
- **US1 (Phase 3)**: depends on Foundational
- **US2 (Phase 4)**: depends on US1's planner core (T028) and turn service (T034). It extends `planner.py` and adds `findings.py`
- **US3 (Phase 5)**: depends on US1's turn endpoint (T035). It is independent of US2: the time limit and recap work over whatever bands the planner has, but G/K-style tests are richer once US2 lands
- **Polish (Phase 6)**: depends on all stories

### Within each story

Tests are written first and must fail → planner/model/AI pieces → service → endpoint → frontend

### Same-file serialisation (not [P])

- `services/api/app/intake/planner.py`: T028 → T047 → T057
- `services/api/app/intake/router.py`: T035 → T059 → T060
- `services/api/app/intake/state.py`: T036 → T058
- `services/api/app/intake/models.py`: T006, T007 and T008 are marked [P] for parallel drafting but must be merged into one file; commit them in sequence
- `services/api/app/intake/jobs.py`: T062 → T070

---

## Parallel Examples

### User Story 1

```bash
# All US1 tests together (written first, all failing):
Task: T019–T021 acceptance (002_us1_free_speech.feature)
Task: T022 contract test (tests/api/test_turns.py)
Task: T023 guardrails, T024 fidelity, T025 unclear (tests/unit/)
Task: T026 adversarial evals, T027 conversation evals (evals/)

# Frontend in parallel with backend T028–T036:
Task: T037 InterviewPage.tsx
Task: T038 CaptionLog + TapOptions components
```

### User Story 2

```bash
Task: T041–T043, T046 acceptance (002_us2_structured_detail.feature)
Task: T044 planner bands unit tests
Task: T045 findings merge unit tests
Task: T050 eval fixtures
```

### User Story 3

```bash
Task: T051–T053 acceptance, T054 contract, T055 token unit, T056 Playwright
Task: T064 RecapPage.tsx, T065 TokenPage.tsx  # alongside backend T057–T063
```

---

## Implementation Strategy

### MVP first (US1 only)

1. Phase 1 Setup → Phase 2 Foundational
2. Phase 3 (US1): voice conversation inside the doctor's set, with guardrails
3. **Stop and validate**: quickstart A (steps 1–4), D, H, I. The adversarial eval must be at 100%
4. Demo it. The interview doesn't conclude yet, which is acceptable for an internal demo but not for patients

### Incremental delivery

1. US1 → a voice conversation that is safe and stays inside the doctor's questions
2. US2 → clinically organised findings (this is what makes feature 004's summary useful)
3. US3 → always ends with a token. **This is the minimum before real patients**, because without it there's no recap or token
4. Polish → evals in all languages, latency/data targets proven, native-speaker review

### Parallel team strategy

After Foundational: developer A takes the US1 backend (T028–T036); developer B takes the US1 frontend (T037–T039) and then the US3 frontend (T064–T066); developer C writes eval fixtures (T026, T027, T050, T067) throughout.

---

## Notes

- Every PR names its requirement IDs (e.g. `INT-FR-008`), per the constitution's Governance section
- Clinical content (questions, rules) comes from the seed or feature 005. Tasks never hard-code clinical wording into Python
- Commit after each task or logical group, and stop at any checkpoint to validate the story on its own
