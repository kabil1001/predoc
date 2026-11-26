# Data Model: Voice Intake Conversation

**Feature**: 002-voice-intake | **Date**: 2026-11-26

Scoped to the entities and fields this feature reads or writes. Full table definitions live in `PREDOC_TECHNICAL_SPEC.md` §8.2 — this file does not duplicate columns owned by feature 001 (`hospital_id`, `doctor_id`, `language`, `speaker_role`, `caregiver_relation`, `patient_name/age/sex`, `started_at`, `expires_at`, `delete_after`, all defined in `specs/001-qr-entry-consent/data-model.md`) or feature 005 (`question_set_version`, `question`, `red_flag_rule` — this feature only *reads* a published question set, never defines one).

## Intake Session (extension)

Feature 001 created this row through `DEMOGRAPHICS`; this feature adds the columns it needs to run and conclude the interview.

| Field | Type | Notes |
|---|---|---|
| `question_set_id` | fk | The doctor's published question-set version in use for this session, locked in at `DOCTOR_SELECT` (feature 001) and never changed mid-interview even if the doctor republishes (FR-004; CFG-FR-005 in feature 005) |
| `token` | text | 3-digit token, unique per hospital per day; assigned only once the patient confirms the recap (FR-011, FR-019) |
| `status` | enum (extended) | Adds `INTERVIEW → RECAP → COMPLETE` to feature 001's states, plus `ABANDONED` (no activity for 30 minutes mid-interview, per `PREDOC_TECHNICAL_SPEC.md` §4.1) |
| `interview_started_at` | timestamptz | Set on the `DEMOGRAPHICS → INTERVIEW` handoff. The 5-min/8-min budget (FR-018) is measured from here, not from feature 001's `started_at`, so consent and doctor selection don't eat interview time (research.md §9) |
| `completed_at` | timestamptz | Already defined in §8.2; this feature is the one that sets it, on `COMPLETE` |
| `last_activity_at` | timestamptz | Updated on every turn; drives the 30-minute `ABANDONED` sweep |
| `pending_question_id` | fk, nullable | The question currently awaiting an answer. Persisted so a dropped connection resumes on exactly this question (FR-012) |
| `pending_attempts` | smallint | Unclear-answer counter for `pending_question_id` (0–2); reset when the question changes. Drives the retry escalation (FR-008, research.md §4) |
| `input_mode` | enum `voice` \| `tap` | `tap` when the device can't record/recognise speech; spoken prompts still play (spec edge case, research.md §8) |

**State transitions owned by this feature**:

```text
[feature 001: DEMOGRAPHICS] --(handoff)--> INTERVIEW
INTERVIEW --(each turn)--> INTERVIEW
INTERVIEW --(planner exhausted OR 8-min limit reached)--> RECAP
RECAP --(patient corrects)--> INTERVIEW  [planner allows only the correction, then returns to RECAP]
RECAP --(patient confirms)--> COMPLETE  [token assigned]
INTERVIEW --(no activity for 30 min)--> ABANDONED  [terminal; findings kept for a partial summary, feature 004]
```

## Turn

One spoken exchange — either the patient speaking or PreDoc replying.

| Field | Type | Notes |
|---|---|---|
| `session_id` | fk | |
| `seq` | int | Strict ordering within the session |
| `speaker` | enum `patient` \| `predoc` | |
| `question_id` | fk, nullable | On `predoc` turns: the question asked (as in §8.2). On `patient` turns: the question being answered, or null for free-form opening speech |
| `input_method` | enum `voice` \| `tap` | `tap` for answers given via the tap-option fallback (FR-008) or in tap mode; those turns have no `audio_s3_key` |
| `text_original` | text | What the patient said, in their own language/script (empty for `predoc` turns, which store their script-shown caption instead) |
| `text_en` | text | English translation (FR-003); this is the field feature 004 reads for the full-conversation view |
| `language` | text | Session's language code |
| `audio_s3_key` | text, nullable | Present for voice turns on either side |
| `stt_confidence` | real, nullable | Null for `predoc` turns |
| `low_fidelity` | bool | Set by the fidelity check (research.md §3) when `text_en` doesn't preserve the original numbers/durations/drug names |
| `intents` | jsonb | The validated `Intents` for a patient turn (`repeat`, `dont_know`, `asks_diagnosis`, `asks_medicine`, `feels_very_unwell`, `correction`). Lets feature 004 show the doctor that the patient asked about a diagnosis or their medicines (spec edge case, research.md §7) |

## Finding

A structured fact extracted from one or more turns.

| Field | Type | Notes |
|---|---|---|
| `session_id` | fk | |
| `fact_key` | text | From the shared fact-key vocabulary (owned by feature 005's question/rule definitions; this feature only consumes it) |
| `kind` | enum `symptom_detail` \| `positive` \| `negative` \| `background` \| `concern` | FR-003, FR-014, FR-015, FR-016, FR-017 each populate specific kinds |
| `value` | jsonb | The structured value (bool/int/enum/string depending on `fact_key`) |
| `value_text_en` | text | Human-readable English rendering (e.g. "radiates to left arm") |
| `status` | enum `answered` \| `unclear` \| `not_answered` \| `not_asked` | `unclear` after 2 failed retries (FR-008); `not_asked` for anything skipped by the 8-minute cap (FR-018) |
| `source_turn_ids` | uuid[] | Every turn this finding was derived from or confirmed by (Constitution Article VI) |
| `superseded_by` | uuid, nullable | Set when the patient corrects this finding later in the same session (research.md §6) |

## Validation rules carried from spec.md

- A `Finding` with `kind = negative` MUST only be created when the patient explicitly said "no" to a specific pertinent-negative question (FR-015) — never inferred from silence.
- At most 3 distinct symptoms may have `symptom_detail`/positive/negative findings beyond the opening complaint (FR-018's detail cap).
- A `patient` turn with `input_method = voice` MUST have `audio_s3_key` and `stt_confidence`; a `tap` turn MUST have neither.
- `pending_attempts` MUST never exceed 2: the third unclear answer writes a `Finding` with `status = unclear` and advances the planner (FR-008).
- When the 8-minute limit triggers `RECAP`, every question the planner never reached gets a `Finding` with `status = not_asked` (FR-018) so feature 004 can list it as a gap.
- `Intake Session.token` MUST be null until `status = COMPLETE` (FR-011/FR-019) — no token exists for an abandoned or still-in-progress session.

## Implementation notes (2026-11-26)

Settled while implementing; `services/api/migrations/versions/002_voice_intake.py` is authoritative.

- **`pending_question_id` and `Turn.question_id` are text, not foreign keys.** They hold a *question instance id*: template questions asked once per symptom ("Since when have you had this?") are instantiated as `q02:fever`, `q02:chest_pain`, so they can't point at a single `question` row. Special values: `correction` (the RECAP correction prompt) and `recap` (the PreDoc turn that holds the recap text).
- **`Intake Session.token_date`** (IST date) makes "unique per hospital per day" an explicit unique index `(hospital_id, token_date, token)`; a check constraint keeps `token` null unless `status = COMPLETE`.
- **`Intake Session.correcting`** (bool) marks the RECAP → INTERVIEW → RECAP correction round-trip.
- **`Intake Session.question_set_id`** is created by feature 001's migration and set at doctor confirmation (001's contract), not added here.
- **`Turn.delete_after` / `Finding.delete_after`** carry the session's retention boundary (§8.2 "patient-data tables also have delete_after"); the purge job deletes by session, and rows cascade.
- **`question.group` gains `related_symptom`**: the pertinent positives/negatives asked when a symptom is present (FR-015). These form the "urgent-symptom checks" band of FR-013. `question.symptom_keys` (text[]) lists the symptoms a question applies to; `["*"]` marks a per-symptom template.
- **`question_set.history_relevance`** (jsonb) stands in for feature 003's rules when deciding whether a history question "feeds a rule for a symptom the patient has" (FR-016).
- **3-symptom cap** (validation rule above): enforced on *follow-up questions* by the planner. A fourth volunteered symptom is still recorded as a finding, just not followed up (FR-018).
- **New table `idempotency_record`** `(session_id, key) → stored response`, kept 24 h (research.md §10).
