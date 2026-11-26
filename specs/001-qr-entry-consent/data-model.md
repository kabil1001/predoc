# Data Model: QR Entry, Consent & Doctor Selection

**Feature**: 001-qr-entry-consent | **Date**: 2026-11-20

Scoped to the entities and fields this feature reads or writes. Full table definitions live in `PREDOC_TECHNICAL_SPEC.md` §8.2 — this file does not duplicate columns owned by other features (e.g. `question_set_id`, `token`, interview timestamps belong to features 002/005) and must not contradict that source.

## Hospital

Looked up by the public slug encoded in the QR code; read-only for this feature.

| Field | Type | Notes |
|---|---|---|
| `name` | text | Shown on the welcome screen |
| `public_slug` | text (unique) | From the QR URL |
| `languages` | text[] | The set of languages this hospital supports (defaults to all 11 POC languages) |
| `local_language` | text | Decides greeting order and which tiles are shown first (FR-002) |

## Doctor (patient-facing read model)

Read-only projection used to build the searchable list in FR-012/FR-016. The full doctor record (credentials, draft/published question sets) is owned by feature 005.

| Field | Type | Notes |
|---|---|---|
| `doctor_code` | text (unique) | Internal identity; not shown to the patient |
| `full_name` | text | Shown to the patient |
| `department_id` | fk | Shown to the patient |
| `room_no` | text, nullable | Shown to the patient if set |
| `visible_in_list` | bool | Hidden doctors are excluded from the list (FR-016) |
| `active` | bool | Deactivated doctors are excluded from the list (FR-016) |
| `has_published_set` | derived bool | A doctor only appears once they have published at least one question-set version (FR-016) |

## Intake Session

The central record this feature creates and advances through its pre-interview states. Ownership of the session continues into feature 002, which adds interview-specific fields (e.g. elapsed time, question progress) not listed here.

| Field | Type | Notes |
|---|---|---|
| `hospital_id` | fk | Set at creation, from the scanned QR code (FR-001) |
| `doctor_id` | fk, nullable until DOCTOR_SELECT | Set only after the patient confirms a doctor (FR-014/FR-015) |
| `language` | text | One of the supported language codes; set once detected or chosen (FR-002) |
| `status` | enum | `STARTED → LANGUAGE → SPEAKER_ROLE → CONSENT → DOCTOR_SELECT → DEMOGRAPHICS` then handed off to feature 002's `INTERVIEW`; or `DECLINED` / `EXPIRED` as terminal exits for this feature |
| `speaker_role` | enum `patient` \| `caregiver` | Set in the speaker-role step (FR-006) |
| `caregiver_relation` | text, nullable | e.g. "mother", "son" — set only when `speaker_role = caregiver` (FR-006/FR-007) |
| `patient_name` | text | Captured in the demographics step (FR-008) |
| `patient_age` | int | Captured in the demographics step (FR-008); supports fractional/under-1 ages for infants |
| `patient_sex` | enum | Captured in the demographics step (FR-008) |
| `started_at` | timestamptz | Session creation time |
| `expires_at` | timestamptz | Midnight local time on the day `started_at` falls on (FR-009) |
| `delete_after` | timestamptz | Retention boundary shared with every patient-data table (Constitution Article V) |

**State transitions owned by this feature**:

```text
STARTED --(language detected/chosen)--> LANGUAGE
LANGUAGE --(speaker role given)--> SPEAKER_ROLE
SPEAKER_ROLE --(consent given)--> CONSENT --(doctor confirmed)--> DOCTOR_SELECT
DOCTOR_SELECT --(name/age/sex given)--> DEMOGRAPHICS --(handoff)--> [feature 002: INTERVIEW]
CONSENT --(declined)--> DECLINED  [terminal]
STARTED --(past midnight of start day)--> EXPIRED  [terminal, any state]
```

## Consent

One record per session, created the moment the patient agrees or declines.

| Field | Type | Notes |
|---|---|---|
| `session_id` | fk (unique) | One consent record per session |
| `consent_text_version` | text | Which wording of the consent message was played (FR-004) |
| `language` | text | Language the consent message was played in |
| `method` | enum `voice` \| `tap` | How the patient responded (FR-004) |
| `given` | bool | `false` for a decline — nothing further is recorded for that session (FR-005) |
| `audio_s3_key` | text, nullable | Present only if consent was given by voice (research.md §4) |
