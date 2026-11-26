# Implementation Plan: QR Entry, Consent & Doctor Selection

**Branch**: `001-qr-entry-consent` | **Date**: 2026-11-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-qr-entry-consent/spec.md`

**Note**: This plan refines the parts of `PREDOC_TECHNICAL_SPEC.md` (the system-wide plan, already written) that apply to this feature. It does not contradict it — it cites it throughout.

## Summary

A patient scans one hospital QR code, gets a session with no login/app, is walked through a scripted (non-AI) sequence — language detection, who's speaking, consent, doctor search/voice-match/confirm, name/age/sex — and lands with a session locked to one doctor's published question set, ready for feature 002's interview to take over. Per `PREDOC_TECHNICAL_SPEC.md` §4.1, every step in this feature is **scripted**: fixed prompts with pre-generated audio, no LLM call, so latency and cost stay low and behavior stays fully deterministic and testable.

## Technical Context

**Language/Version**: Python 3.12 (backend), TypeScript + React 18 (patient PWA), per `PREDOC_TECHNICAL_SPEC.md` §2.

**Primary Dependencies**: FastAPI + Pydantic v2 + SQLAlchemy 2 (async) + Alembic (backend); Vite + MediaRecorder + Web Audio (patient PWA); `rapidfuzz` + `indic-transliteration` for doctor-name voice matching (§6.4); a `SpeechProvider` interface (Sarvam AI primary, AWS Transcribe/Polly alternative) for language detection, speech-to-text and the scripted prompt audio (§2, §6.1).

**Storage**: Amazon RDS PostgreSQL 16 (`hospital`, `doctor`, `intake_session`, `consent` tables — §8.2); S3 for the one-off consent voice clip, if given by voice.

**Testing**: pytest + pytest-asyncio + httpx for the API; pytest-bdd running the Gherkin scenarios from `spec.md` as acceptance tests; Playwright (Chrome Android emulation) for the end-to-end QR → consent → doctor-selection flow.

**Target Platform**: Mobile browser PWA — Chrome on Android, Safari on iOS (NFR-08); backend on ECS Fargate behind an ALB, in `ap-south-1`.

**Project Type**: Web application — a frontend PWA (`apps/patient-web`) plus a backend API (`services/api`).

**Performance Goals**: Intake page ready to use in ≤5 s on a mid-range Android phone over a weak connection (shared NFR with feature 002, INT-NFR-003); every step in this feature is scripted (no LLM round-trip), so its own latency budget is dominated by page load and audio playback, not a model call.

**Constraints**: No microphone permission is requested until consent is given (Constitution Article IV); a session expires at midnight local time on the day it started (FR-009); the doctor list only ever includes active, visible doctors with at least one published question set (FR-016); HTTPS only, consent record stored with language/version/method/time (FR-004).

**Scale/Scope**: One hospital, up to 5 doctors, roughly 100 intakes/day (NFR-03) — sized for a single-hospital POC, not multi-tenant scale.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Article | Compliance for this feature |
|---|---|
| I. Doctor decides, no diagnosis | This feature has no diagnostic output at all — it only collects consent, doctor choice and demographics. Nothing it produces names a condition. **Pass.** |
| II. Voice first | Every step (language, speaker role, consent, doctor search, demographics) is voice-first with tap as fallback (FR-002, FR-004, FR-008, FR-013). **Pass.** |
| III. Patient's language in, English out | All prompts and the doctor-selection read-back play in the patient's chosen language (FR-002, FR-014); this feature produces no doctor-facing English artifact yet (that starts in feature 004), so the "English out" half is not yet exercised here — not a violation, just out of this feature's scope. **Pass.** |
| IV. Consent before recording | Core to this feature: microphone access is requested only after consent (FR-003–FR-005); a declined patient is told to see the doctor as usual with nothing recorded. **Pass.** |
| V. Protect the data | Consent record and session fields are stored encrypted in `ap-south-1`; `delete_after` is set per the shared retention job (§8.3). **Pass.** |
| VI. Every AI output can be checked | No generative AI output exists in this feature — language detection and doctor-name matching are deterministic (confidence score / fuzzy-match score), not generated text, so there is nothing to hallucinate. **Pass (N/A by design).** |
| VII. Works on a basic phone | PWA, Android Chrome/iOS Safari, no install (NFR-08). **Pass.** |
| VIII. Tests first | Every Gherkin scenario in `spec.md` becomes a pytest-bdd test before the corresponding endpoint/screen is built (Phase 2 `tasks.md` will enforce ordering). **Pass (commitment, enforced at /speckit-tasks time).** |
| IX. Each doctor owns their questions | This feature only **selects and locks in** the chosen doctor's already-published question set (FR-015); it never edits or decides content. **Pass.** Depends on feature 005 existing for any doctor to appear in the list at all — tracked as a cross-feature dependency, not a violation. |

No violations. **Complexity Tracking is not needed for this feature.**

**Post-Phase 1 re-check**: `data-model.md`, `contracts/patient-api.md` and `quickstart.md` introduce no new dependency, state, or endpoint that wasn't already covered above — no article status changes. Gate remains **pass**.

## Project Structure

### Documentation (this feature)

```text
specs/001-qr-entry-consent/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

Matches the repository layout already fixed in `PREDOC_TECHNICAL_SPEC.md` §15 (Option 2: web application — a frontend PWA plus a backend API, no mobile-native or CLI option applies):

```text
services/api/
├── app/
│   ├── hospitals/        # GET /hospitals/{slug} — ENT-FR-001
│   ├── doctors/          # doctor list/search, voice-match — ENT-FR-012/013/016, CFG-FR-013
│   ├── intake/           # session state machine: STARTED→LANGUAGE→SPEAKER_ROLE→CONSENT→
│   │                     # DOCTOR_SELECT→DEMOGRAPHICS — ENT-FR-002…011/014/015
│   └── main.py
├── migrations/            # Alembic: hospital, doctor (read subset), intake_session, consent
└── tests/
    ├── unit/               # planner-free logic: language fallback, fuzzy-match scoring
    ├── api/                # contract tests for every endpoint in contracts/
    └── acceptance/         # pytest-bdd, one .feature file per spec.md scenario group

apps/patient-web/
├── src/
│   ├── pages/              # Language, SpeakerRole, Consent, DoctorPicker, Demographics
│   ├── components/         # LanguageTile, MicButton, DoctorSearchResult, ConfirmDialog
│   └── services/           # apiClient (generated from services/api/openapi.json)
└── tests/                  # Playwright E2E: QR → language → consent → doctor → demographics
```

**Structure Decision**: Web application structure (frontend PWA + backend API), reusing the `hospitals`, `doctors` and `intake` backend modules and the `patient-web` frontend app already named in `PREDOC_TECHNICAL_SPEC.md` §3.2/§15 — this feature does not introduce any new top-level module; it is the first feature to populate `intake`'s pre-interview states.

## Complexity Tracking

> No Constitution Check violations — this section is intentionally empty.
