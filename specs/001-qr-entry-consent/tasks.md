---

description: "Task list template for feature implementation"
---

# Tasks: QR Entry, Consent & Doctor Selection

**Input**: Design documents from `/specs/001-qr-entry-consent/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/patient-api.md, quickstart.md

**Tests**: Included — `plan.md`'s Constitution Check commits to Article VIII (Tests First, NON-NEGOTIABLE): every Gherkin scenario in `spec.md` becomes a pytest-bdd test before its corresponding endpoint/screen is built.

**Organization**: Tasks are grouped by user story (US1, US2, US3) from `spec.md`, in priority order, so each story is independently implementable and testable.

**Revision note (2026-11-20)**: T016, T033, T038, T042 and T061 were added after a `/speckit-clarify` + `/speckit-analyze` pass closed coverage gaps for FR-011, FR-017, SC-001, SC-002 and SC-004. Every task from the original pass keeps its content; only numbering shifted to make room.

**Implementation note (2026-11-26)**: All tasks complete. Deviations: (1) T052's speaker endpoint was built during US1 because consent can't be reached without it, so US3's tests T049–T051 passed on first run instead of failing first; (2) the patient app is tap-only before consent to satisfy T060/Article IV (see `checklists/quickstart-run.md` open item 1); (3) npm workspaces are used instead of pnpm; (4) `question_set_id` is set at doctor confirmation (this feature's contract) rather than added by feature 002.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- File paths follow the Project Structure in `plan.md` (`services/api/app/...`, `apps/patient-web/src/...`)

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and basic structure, per `plan.md` Project Structure and Technical Context

- [X] T001 Create the repo skeleton for this feature's modules: `services/api/app/{hospitals,doctors,intake,speech}/`, `apps/patient-web/src/{pages,components,services}/`, per `plan.md` Project Structure
- [X] T002 [P] Initialize the backend project in `services/api` (Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 async, Alembic) per `plan.md` Technical Context
- [X] T003 [P] Initialize the patient PWA project in `apps/patient-web` (Vite, React 18, TypeScript) per `plan.md` Technical Context
- [X] T004 [P] Configure linting/formatting: ruff + mypy for `services/api`, eslint + tsc for `apps/patient-web`
- [X] T005 [P] Add `rapidfuzz` and `indic-transliteration` dependencies to `services/api` for doctor-name voice matching, per research.md §3
- [X] T006 [P] Scaffold the `SpeechProvider` dependency (Sarvam AI client + AWS fallback adapter stub) in `services/api/app/speech/`, per research.md §1

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T007 Create the Alembic migration for the `hospital`, `doctor` (read-model subset), `intake_session`, and `consent` tables in `services/api/migrations/`, per data-model.md
- [X] T008 [P] Implement the Hospital model in `services/api/app/hospitals/models.py`, covering `Hospital.name`, `Hospital.public_slug`, `Hospital.languages`, `Hospital.local_language` (data-model.md Hospital)
- [X] T009 [P] Implement the Doctor read-model in `services/api/app/doctors/models.py`, covering `Doctor.doctor_code`, `Doctor.full_name`, `Doctor.department_id`, `Doctor.room_no`, `Doctor.visible_in_list`, `Doctor.active`, `Doctor.has_published_set` (data-model.md Doctor)
- [X] T010 [P] Implement the Intake Session model and its `status` state enum in `services/api/app/intake/models.py`, covering `Intake Session.hospital_id`, `.doctor_id`, `.language`, `.status`, `.speaker_role`, `.caregiver_relation`, `.started_at`, `.expires_at`, `.delete_after` (data-model.md Intake Session)
- [X] T011 [P] Implement the Consent model in `services/api/app/intake/models.py`, covering `Consent.session_id`, `.consent_text_version`, `.language`, `.method`, `.given`, `.audio_s3_key` (data-model.md Consent)
- [X] T012 Implement anonymous per-session token issuance and an auth dependency enforcing the Authorisation rule in `contracts/patient-api.md`, in `services/api/app/intake/auth.py`
- [X] T013 Implement the `SpeechProvider` wrapper (`transcribe`/`synthesize`) used by language detection and doctor voice-matching, in `services/api/app/speech/provider.py`, per research.md §1
- [X] T014 Configure structured JSON logging with no patient data in log output, in `services/api/app/main.py` (Constitution Article V)
- [X] T015 [P] Implement the default `Intake Session.delete_after` and `Intake Session.expires_at` assignment at session creation, in `services/api/app/intake/models.py` (data-model.md Intake Session; FR-009)
- [X] T016 [P] Implement a shared `SafetyBanner` component — the persistent "tell hospital staff now if very unwell" line — in `apps/patient-web/src/components/SafetyBanner.tsx`, for every patient-facing screen to compose (FR-011)

**Checkpoint**: Foundation ready — user story implementation can now begin

---

## Phase 3: User Story 1 - Start intake with no app, login or form (Priority: P1) 🎯 MVP

**Goal**: A patient scans the hospital QR code, hears and responds to a consent message in their own language, and either proceeds (mic access requested only now) or is told they can see the doctor as usual.

**Independent Test**: Open the hospital's QR-code link on an Android phone and confirm the page opens with no login, plays a consent message, and correctly handles both an accept and a decline — independent of doctor selection or caregiver handling.

### Tests for User Story 1

- [X] T017 [P] [US1] Acceptance test: QR scan opens the intake page with no login and plays consent (spec.md US1 scenario 1) in `services/api/tests/acceptance/001_start_intake.feature`
- [X] T018 [P] [US1] Acceptance test: declining consent records nothing and tells the patient to see the doctor as usual (spec.md US1 scenario 2) in `services/api/tests/acceptance/001_start_intake.feature`
- [X] T019 [P] [US1] Acceptance test: a session opened the next day is told to scan again (spec.md US1 scenario 3) in `services/api/tests/acceptance/001_start_intake.feature`
- [X] T020 [P] [US1] Acceptance test: a second scan on the same phone creates an independent new session (spec.md US1 scenario 4) in `services/api/tests/acceptance/001_start_intake.feature`
- [X] T021 [P] [US1] Contract test for `GET /hospitals/{slug}` and `POST /sessions` in `services/api/tests/api/test_entry.py` per contracts/patient-api.md
- [X] T022 [P] [US1] Contract test for `POST /sessions/{id}/consent` (given=true and given=false paths) in `services/api/tests/api/test_consent.py` per contracts/patient-api.md
- [X] T023 [P] [US1] Contract test for `GET /sessions/{id}` returning 410 on an expired session in `services/api/tests/api/test_session_resume.py` per contracts/patient-api.md

### Implementation for User Story 1

- [X] T024 [US1] Implement `GET /hospitals/{slug}` in `services/api/app/hospitals/router.py` per contracts/patient-api.md
- [X] T025 [US1] Implement `POST /sessions` (create session, set `Intake Session.expires_at` to midnight local time, `Intake Session.delete_after`) in `services/api/app/intake/router.py` (depends on T010, T015; FR-001, FR-009, FR-010)
- [X] T026 [US1] Implement `GET /sessions/{id}` resume, returning 410 when `Intake Session.status = EXPIRED` in `services/api/app/intake/router.py` (depends on T025; FR-009)
- [X] T027 [US1] Implement `POST /sessions/{id}/language` (auto-detect via the SpeechProvider, top-2 fallback prompt on low confidence) in `services/api/app/intake/router.py` (depends on T013; FR-002)
- [X] T028 [US1] Implement `POST /sessions/{id}/consent`, writing the `Consent` record and gating microphone-dependent features until `given = true` in `services/api/app/intake/router.py` (depends on T011; FR-003, FR-004, FR-005; Constitution Article IV)
- [X] T029 [US1] Implement the patient-web Welcome/Language screen (11-language tile picker + mic button), composing the shared SafetyBanner (T016, FR-011), in `apps/patient-web/src/pages/Language.tsx`, calling `POST /sessions/{id}/language`
- [X] T030 [US1] Implement the patient-web Consent screen (Yes/No buttons + mic, microphone permission requested only after "Yes"), composing the shared SafetyBanner (T016, FR-011), in `apps/patient-web/src/pages/Consent.tsx`, calling `POST /sessions/{id}/consent`
- [X] T031 [US1] Implement the patient-web expired-session screen, composing the shared SafetyBanner (T016, FR-011), shown on a 410 from `GET /sessions/{id}`, in `apps/patient-web/src/pages/SessionExpired.tsx`
- [X] T032 [US1] Implement the demographics step — `POST /sessions/{id}/demographics` in `services/api/app/intake/router.py` and the patient-web Demographics screen (composing the shared SafetyBanner, T016, FR-011) in `apps/patient-web/src/pages/Demographics.tsx` — writing `Intake Session.patient_name`, `.patient_age`, `.patient_sex` (data-model.md Intake Session; FR-008). Included in this story to complete the entry flow's handoff to feature 002, even though it is not covered by US1's own acceptance scenarios.

**Checkpoint**: User Story 1 is fully functional and independently testable — a patient can scan, consent (or decline), and reach demographics without ever selecting a doctor.

---

## Phase 4: User Story 2 - Choose the doctor you're visiting (Priority: P2)

**Goal**: A consented patient picks their doctor by typing or by voice, confirms the match, and the session is locked to that doctor's published question set.

**Independent Test**: Given an already-consented session, search for a doctor by typed partial name and by spoken name, confirm a match, and verify the session is linked to that doctor.

### Tests for User Story 2

- [X] T033 [P] [US2] Build the doctor-name voice-match test fixture set — at least 5 spoken variants (natural mispronunciations, nicknames, accents) per active doctor — in `services/api/tests/fixtures/doctor_name_variants.yaml`, to validate SC-004
- [X] T034 [P] [US2] Acceptance test: typed partial-name search finds and confirms a doctor (spec.md US2 scenario 1) in `services/api/tests/acceptance/001_doctor_selection.feature`
- [X] T035 [P] [US2] Acceptance test: spoken doctor name returns ranked matches and requires confirmation (spec.md US2 scenario 2) in `services/api/tests/acceptance/001_doctor_selection.feature`
- [X] T036 [P] [US2] Acceptance test: "I don't know" directs the patient to the registration desk (spec.md US2 scenario 3) in `services/api/tests/acceptance/001_doctor_selection.feature`
- [X] T037 [P] [US2] Acceptance test: the doctor list only ever includes active, visible doctors with a published set, sorted by name (spec.md US2 scenario 4) in `services/api/tests/acceptance/001_doctor_selection.feature`
- [X] T038 [P] [US2] Acceptance test: when zero doctors are eligible (none active, visible, and published), the patient sees the same "ask at the registration desk, scan again" dead-end as the "I don't know" path (spec.md FR-017) in `services/api/tests/acceptance/001_doctor_selection.feature`
- [X] T039 [P] [US2] Contract test for `GET /sessions/{id}/doctors?q=` in `services/api/tests/api/test_doctor_search.py` per contracts/patient-api.md
- [X] T040 [P] [US2] Contract test for `POST /sessions/{id}/doctors/voice-match` in `services/api/tests/api/test_doctor_voice_match.py` per contracts/patient-api.md (depends on T033; validates SC-004's ≥5-variants-per-doctor fixture)
- [X] T041 [P] [US2] Contract test for `POST /sessions/{id}/doctor` (confirm, and 409 when the doctor is no longer eligible) in `services/api/tests/api/test_doctor_confirm.py` per contracts/patient-api.md
- [X] T042 [P] [US2] Acceptance test: doctor search and voice-match succeed with zero staff-assist events across a representative sample of supported languages, validating SC-002's ≥90% target, in `services/api/tests/acceptance/001_doctor_selection.feature`

### Implementation for User Story 2

- [X] T043 [US2] Implement `GET /sessions/{id}/doctors?q=`, filtering on `Doctor.visible_in_list`, `Doctor.active`, `Doctor.has_published_set`, sorted by `Doctor.full_name`, and returning an explicit eligible-doctor count so the frontend can distinguish "no doctors at all" (FR-017) from "no search matches", in `services/api/app/doctors/router.py` (depends on T009; FR-012, FR-016, FR-017)
- [X] T044 [US2] Implement the voice-match pipeline (transcribe → transliterate → `rapidfuzz` top-3) in `services/api/app/doctors/voice_match.py` (depends on T005, T013; research.md §3)
- [X] T045 [US2] Implement `POST /sessions/{id}/doctors/voice-match`, wiring T044, in `services/api/app/doctors/router.py` (FR-013)
- [X] T046 [US2] Implement `POST /sessions/{id}/doctor` — confirms and locks `Intake Session.doctor_id`, returns 409 if the doctor is no longer eligible — in `services/api/app/intake/router.py` (depends on T010, T043; FR-014, FR-015)
- [X] T047 [US2] Implement the patient-web Doctor Picker screen (search box + mic, top-3 voice results, read-back confirmation), composing the shared SafetyBanner (T016, FR-011), and routing to the DoctorUnknown screen (T048) when the eligible-doctor count is zero (FR-017), in `apps/patient-web/src/pages/DoctorPicker.tsx`
- [X] T048 [US2] Implement the patient-web "ask at registration desk" screen, composing the shared SafetyBanner (T016, FR-011), reused for both the "I don't know" path and the zero-eligible-doctors case (FR-017), in `apps/patient-web/src/pages/DoctorUnknown.tsx`

**Checkpoint**: User Stories 1 and 2 both work independently — a patient can complete entry and separately be verified to reach a correctly locked doctor selection.

---

## Phase 5: User Story 3 - Someone else answers, or consent can't be given directly (Priority: P3)

**Goal**: A caregiver can answer on behalf of a minor or a patient who can't answer for themselves, with every later prompt addressed to the caregiver and the record showing who answered; a patient with no eligible caregiver is directed to see the doctor as usual.

**Independent Test**: Start a session, declare "speaking for someone else," provide the relation, and verify the resulting record shows who answered; separately, verify the no-caregiver dead-end.

### Tests for User Story 3

- [X] T049 [P] [US3] Acceptance test: a parent consents and answers for a child, recorded as "Answered by: parent" (spec.md US3 scenario 1) in `services/api/tests/acceptance/001_caregiver.feature`
- [X] T050 [P] [US3] Acceptance test: a patient who can't consent for themselves with no caregiver present is told to see the doctor as usual (spec.md US3 scenario 2) in `services/api/tests/acceptance/001_caregiver.feature`
- [X] T051 [P] [US3] Contract test for `POST /sessions/{id}/speaker` (role=caregiver + relation, and the no-caregiver dead-end) in `services/api/tests/api/test_speaker_role.py` per contracts/patient-api.md

### Implementation for User Story 3

- [X] T052 [US3] Implement `POST /sessions/{id}/speaker`, capturing `Intake Session.speaker_role` and `.caregiver_relation`, and the no-caregiver dead-end, in `services/api/app/intake/router.py` (depends on T010; FR-006, FR-007)
- [X] T053 [US3] Implement the patient-web Speaker Role screen (Myself / For someone else buttons + mic, relation capture), composing the shared SafetyBanner (T016, FR-011), in `apps/patient-web/src/pages/SpeakerRole.tsx`
- [X] T054 [US3] Implement the patient-web "see the doctor as usual" dead-end screen for a patient with no eligible caregiver, composing the shared SafetyBanner (T016, FR-011), in `apps/patient-web/src/pages/NoCaregiver.tsx`
- [X] T055 [US3] Thread `caregiver_relation` through every later prompt's phrasing (consent, doctor confirmation, demographics) so questions address the caregiver, not the patient, in `apps/patient-web/src/services/promptPhrasing.ts` (depends on T030, T047, T032)

**Checkpoint**: All three user stories are independently functional.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [X] T056 [P] Add a test asserting no patient data appears in structured logs, in `services/api/tests/unit/test_logging_redaction.py` (Constitution Article V)
- [X] T057 [P] Generate `services/api/openapi.json` and publish generated types to `packages/api-types/`, per `PREDOC_TECHNICAL_SPEC.md` §2
- [X] T058 Run quickstart.md Scenarios A–F end-to-end against a locally running stack and record the results
- [X] T059 [P] Add a Playwright E2E test covering the full QR → consent → doctor → demographics happy path in `apps/patient-web/tests/e2e/001_full_entry.spec.ts`
- [X] T060 Verify no microphone permission request occurs anywhere in `apps/patient-web` before consent is given (Constitution Article IV) — manual review plus an automated check in `apps/patient-web/tests/e2e/001_full_entry.spec.ts`
- [X] T061 [P] Implement funnel-event logging (STARTED → CONSENTED → DOCTOR_SELECT → DEMOGRAPHICS), with no patient data in the event payload, in `services/api/app/intake/analytics.py`, to measure SC-001's ≥85% target (Constitution Article V)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion — BLOCKS all user stories
- **User Stories (Phase 3–5)**: All depend on Foundational phase completion; can proceed in parallel or sequentially in priority order (P1 → P2 → P3)
- **Polish (Phase 6)**: Depends on all three user stories being complete

### User Story Dependencies

- **US1 (P1)**: No dependency on US2/US3; its own independent test does not require a doctor to be chosen
- **US2 (P2)**: Requires a consented session to exist (from US1's `POST /sessions/{id}/consent`), but is independently testable given a pre-consented fixture session; does not require US3
- **US3 (P3)**: Requires a session to exist (from US1's `POST /sessions`), but is independently testable given a fixture session at the speaker-role step; does not require US2. T055 is the one cross-story integration task, run only after US1's and US2's screens exist.

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Models (Phase 2) before services/endpoints
- Endpoints before the patient-web screens that call them
- Story complete before moving to the next priority, if working sequentially

### Parallel Opportunities

- All Setup tasks marked [P] (T002–T006) can run in parallel
- All Foundational tasks marked [P] (T008–T011, T015, T016) can run in parallel after T007
- Once Foundational completes, US1, US2 and US3 can be staffed and started in parallel
- All test tasks within a story marked [P] can run in parallel
- T056, T057, T059, T061 in Polish can run in parallel

---

## Parallel Example: User Story 1

```bash
# Launch all tests for User Story 1 together:
Task: "Acceptance test: QR scan opens the intake page with no login (001_start_intake.feature)"
Task: "Acceptance test: declining consent records nothing (001_start_intake.feature)"
Task: "Contract test for GET /hospitals/{slug} and POST /sessions (test_entry.py)"
Task: "Contract test for POST /sessions/{id}/consent (test_consent.py)"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL — blocks all stories)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: run quickstart.md Scenarios A (through demographics) and B independently
5. Demo: a patient can scan, consent, and reach the demographics step with no doctor selection yet required

### Incremental Delivery

1. Setup + Foundational → foundation ready
2. Add US1 → validate independently → MVP
3. Add US2 → validate independently (quickstart Scenarios A, C, D) → doctor routing now works end to end
4. Add US3 → validate independently (quickstart Scenario F) → caregiver/minor path complete
5. Polish → full quickstart.md run, logging/mic-permission audits, funnel-analytics review

### Parallel Team Strategy

With multiple developers: complete Setup + Foundational together, then split US1/US2/US3 across developers once Foundational is done; integrate at T055 and in Phase 6.

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to US1/US2/US3 for traceability
- Verify tests fail before implementing
- Commit after each task or logical group
- Stop at any checkpoint to validate a story independently
