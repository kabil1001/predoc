# Contract: Patient API — Entry, Consent & Doctor Selection

**Feature**: 001-qr-entry-consent | **Date**: 2026-11-20

REST over HTTPS, JSON, under `/api/p` (anonymous per-session token in a header), per `PREDOC_TECHNICAL_SPEC.md` §9.1. This file documents only the endpoints this feature owns; the full OpenAPI document (`services/api/openapi.json`) is the generated source of truth once implemented, and frontend types are generated from it.

## `GET /hospitals/{slug}`

Resolves the hospital from the QR code's slug before any session exists.

- **Request**: path `slug` (public hospital slug).
- **Response 200**: `{ name, languages: string[], local_language, prompt_audio_base_url }`
- **Response 404**: unknown slug — the patient app shows a generic "scan a valid hospital QR code" message.
- **Implements**: FR-001.

## `POST /sessions`

Creates a new intake session. Called immediately after `GET /hospitals/{slug}` succeeds.

- **Request**: `{ hospital_slug }`
- **Response 201**: `{ session_id, session_token, status: "STARTED" }`
- **Implements**: FR-001, FR-010.

## `GET /sessions/{id}`

Resumes a session — returns current state and the next prompt to play. Used both for normal step-by-step progression and for resuming after a dropped connection.

- **Response 200**: `{ status, language, next_prompt_id }`
- **Response 410 (Gone)**: session is `EXPIRED` — the app shows "scan the QR code again."
- **Implements**: FR-009.

## `POST /sessions/{id}/language`

Sets the session language, either from auto-detection (passed from a prior transcribe call) or from an explicit tile tap.

- **Request**: `{ lang }` OR an audio clip for detection.
- **Response 200**: `{ language, confidence, needs_confirmation: bool, candidates?: [lang, lang] }`
- **Implements**: FR-002.

## `POST /sessions/{id}/speaker`

Records whether the patient or a caregiver is speaking.

- **Request**: `{ role: "patient" | "caregiver", relation?: string }` or an audio clip to be parsed into the same shape.
- **Response 200**: `{ role, relation }`
- **Implements**: FR-006, FR-007.

## `POST /sessions/{id}/consent`

Records consent (or decline) after the consent message has played.

- **Request**: `{ given: bool, method: "voice" | "tap" }` + optional audio clip when `method = "voice"`.
- **Response 200** (`given = true`): `{ status: "CONSENT" }` — session MUST now request microphone permission for the first time.
- **Response 200** (`given = false`): `{ status: "DECLINED" }` — no further data is collected for this session.
- **Implements**: FR-003, FR-004, FR-005.

## `GET /sessions/{id}/doctors?q=`

Searchable doctor list, filtered server-side by typed query (name or department substring).

- **Response 200**: `{ doctors: [{ doctor_id, full_name, department, room_no }], sorted_by: "name" }` — only active, visible doctors with a published question set are included.
- **Implements**: FR-012, FR-016.

## `POST /sessions/{id}/doctors/voice-match`

Matches a spoken doctor name to the top 3 candidates.

- **Request**: audio clip.
- **Response 200**: `{ matches: [{ doctor_id, full_name, department, room_no, score }] }` (up to 3, ranked).
- **Response 200 (empty)**: `{ matches: [] }` — the app highlights the search box and asks the patient to choose from the list.
- **Implements**: FR-013.

## `POST /sessions/{id}/doctor`

Confirms the chosen doctor, locking the session to that doctor's published question set.

- **Request**: `{ doctor_id }`
- **Response 200**: `{ status: "DOCTOR_SELECT", doctor: { full_name, department, room_no } }` — this response is what the app reads back to the patient for confirmation.
- **Response 409**: the chosen doctor is no longer active/visible, or has no published set — the app returns to the doctor list.
- **Implements**: FR-014, FR-015.

## `POST /sessions/{id}/demographics`

Captures name, age and sex, by voice or by form fallback.

- **Request**: `{ name, age, sex }` or an audio clip parsed into the same shape.
- **Response 200**: `{ status: "DEMOGRAPHICS" }` — session is now ready for feature 002's interview to begin.
- **Implements**: FR-008.

## Authorisation rule

Every endpoint above is scoped to the anonymous session token issued by `POST /sessions`; a request bearing a different session's token, or none, is rejected. There is no doctor-facing endpoint in this feature's contract (doctor list data is read-only and public to any consented session at that hospital).

## Implementation notes (2026-11-26)

Additive details settled during implementation; `services/api/openapi.json` is authoritative.

- **Auth header**: `X-Session-Token`. Missing token → 401; wrong token or unknown session → 403 (same response, so session ids can't be probed). Every session endpoint returns **410** once expired, not only `GET`.
- **`GET /sessions/{id}`** also returns `speaker_role`, `caregiver_relation`, and `doctor` (`{full_name, department, room_no}` or null).
- **`POST /sessions/{id}/language`**: JSON `{lang}` or multipart `audio`. On low confidence, `language` is null and `candidates` holds the top two; nothing changes until the patient picks. Detection audio is never stored (Article IV). Allowed in any non-terminal state (the picker is usable at any time).
- **`POST /sessions/{id}/speaker`**: also accepts `{role: "patient", no_caregiver: true}` → `{status: "DECLINED", next_prompt_id: "see_doctor_as_usual"}` (FR-007). `relation` ∈ son, daughter, mother, father, husband, wife, other. Unclear audio → 422 `{needs_tap: true}`. Responses include `status` and `next_prompt_id`.
- **`POST /sessions/{id}/consent`**: `multipart/form-data` (`given`, `method`, optional `audio`) so a voice clip can travel with it. The clip is stored only when `given = true` and `method = voice`. Second call → 409.
- **`GET /sessions/{id}/doctors`**: response adds `eligible_count` (FR-017: zero means show the desk dead-end; it's distinct from "no search matches").
- **`POST /sessions/{id}/doctor`**: also locks `question_set_id` to the doctor's currently published set; may be called again to change doctor until demographics are given.
- **`POST /sessions/{id}/demographics`**: JSON only. A patient answering for themselves with `age < 18` gets `{status: "DECLINED", next_prompt_id: "needs_guardian"}` and nothing is stored (FR-007).
- **New `POST /sessions/{id}/demographics/parse`**: multipart `field` (name|age|sex) + `audio` → `{field, value, transcript}` for read-back. Stores nothing.
