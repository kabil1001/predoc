# Contract: Patient API — Voice Intake Conversation

**Feature**: 002-voice-intake | **Date**: 2026-11-26

REST over HTTPS, JSON (audio as `multipart/form-data`), under `/api/p` — same anonymous per-session token scheme as `specs/001-qr-entry-consent/contracts/patient-api.md`, and the same endpoints listed in `PREDOC_TECHNICAL_SPEC.md` §9.1. This file documents the two endpoints this feature adds, plus the fields this feature adds to `GET /sessions/{id}` (defined in feature 001's contract — extended, not replaced). Field definitions are in [data-model.md](../data-model.md).

## Shared response shape: `Prompt`

Every response that asks the patient something carries the same object, so the Interview screen renders one shape regardless of endpoint:

```json
{
  "caption": "समझ गया। क्या दर्द के साथ पसीना आता है?",
  "audio_base64": "...",
  "question_id": "q_chest_pain_sweating",
  "input": "voice",
  "tap_options": null
}
```

- `input`: `"voice"` normally; `"voice_or_tap"` on the second unclear attempt (FR-008), or always when the session's `input_mode = tap` (no speech recognition on the device).
- `tap_options`: `null` for `input = "voice"`; otherwise `[{ "value": "yes", "label": "हाँ" }, ...]`, derived from the question's `answer_type`/`choices` (feature 005), always including an "I don't know" option (FR-009).
- `audio_base64` may be omitted when the prompt is a pre-synthesised fixed line or a cached planner-default question; the response then carries `audio_url` (CloudFront) instead (`PREDOC_TECHNICAL_SPEC.md` §4.4, §6.3).

## `POST /sessions/{id}/turns`

The core interview loop. Called once per patient answer.

- **Request, voice** (`multipart/form-data`): `audio` (WebM/Opus or MP4/AAC clip, ≤30 s), `question_id` (the `Prompt.question_id` being answered; omitted for the opening free-form complaint).
- **Request, tap** (`application/json`): `{ "question_id": "q_...", "tap_value": "yes" }`. Accepted only when the last `Prompt.input` was `voice_or_tap`, otherwise **422**.
- **Response 200 (continue)**:
  ```json
  {
    "status": "INTERVIEW",
    "prompt": { "...": "Prompt" },
    "urgent_alert": false,
    "elapsed_seconds": 142,
    "time_limit_seconds": 480
  }
  ```
  `urgent_alert` is set when feature 003's red-flag rules raise an **urgent** flag on this turn's findings. This endpoint surfaces the flag; it does not evaluate the rules itself (see plan.md → Cross-Feature Dependencies & Risks).
- **Response 200 (interview finished)**: `{ "status": "RECAP", "recap": { "caption": "...", "audio_base64": "..." }, "urgent_alert": false }`. Sent once the planner has no more allowed questions, or once the 8-minute limit has forced the safety → concern wrap-up (FR-018).
- **Response 409**: session is not in `INTERVIEW` (e.g. still `DEMOGRAPHICS` from feature 001, or already `RECAP`/`COMPLETE`/`ABANDONED`).
- **Response 413**: audio over 30 s or over the size cap.
- **Response 503** with `{ "retry": true }`: STT or Claude timed out after one server-side retry. The client re-sends the same clip; nothing was persisted for the failed attempt, so no duplicate turn is created (FR-012).
- **Idempotency**: the client sends an `Idempotency-Key` header (UUID per recorded clip). A repeat with the same key returns the original response, so a retry after a dropped connection never double-counts a turn.
- **Guarantees** (all enforced server-side, never left to the model): `prompt.question_id` is in the planner's allowed list (Article IX); a diagnosis or medicine question gets the fixed pre-translated reply (Article I, FR-010); `prompt.caption` is in the session language (FR-002).
- **Implements**: FR-001 – FR-010, FR-012 – FR-018.

## `POST /sessions/{id}/recap/confirm`

Confirms the recap, or starts a correction.

- **Request**: `{ "confirmed": true }` or `{ "confirmed": false }`.
- **Response 200** (`confirmed = true`): `{ "status": "COMPLETE", "token": "042", "token_audio_url": "..." }`. `Intake Session.token` is assigned here, not earlier (FR-011, FR-019). The client plays the token audio twice and stores the token in `localStorage` for the day (`PREDOC_TECHNICAL_SPEC.md` §10.1).
- **Response 200** (`confirmed = false`): `{ "status": "INTERVIEW", "prompt": { "...": "Prompt" } }`. The prompt is a fixed "what would you like to change?" line. The patient's correction then goes through `POST /turns` like any other answer (`intents.correction`, research.md §6), after which the planner returns straight to `RECAP` with the updated facts, matching the `RECAP → INTERVIEW` transition in `PREDOC_TECHNICAL_SPEC.md` §4.1.
- **Response 409**: session is not in `RECAP`.
- **Implements**: FR-011, FR-019.

## `POST /sessions/{id}/input-mode`

Switches the session to tap mode when the device can't record or recognise speech (research.md §8).

- **Request**: `{ "input_mode": "tap" }`. Only `tap` is accepted: a session never switches back to voice mid-interview.
- **Response 200**: `{ "status": "INTERVIEW", "prompt": { "...": "Prompt" } }`, where the prompt has `input = "voice_or_tap"` and `tap_options`. Spoken prompts keep playing.
- **Response 409**: session is not in `INTERVIEW`.
- **Implements**: spec.md edge case (no speech recognition), FR-008; Article II.

## `GET /sessions/{id}` (extended)

Same endpoint as feature 001. This feature adds:

| `status` | Extra fields |
|---|---|
| `INTERVIEW` | `prompt` (re-issues the prompt for `pending_question_id`, with the same `input`/`tap_options` as before the drop), `elapsed_seconds`, `time_limit_seconds` |
| `RECAP` | `recap` (same shape as above) |
| `COMPLETE` | `token`, `token_audio_url` — available all day until `expires_at` (FR-019) |
| `ABANDONED` | none; the client shows a "please ask the desk" screen |

This is what lets a dropped connection resume mid-interview instead of restarting (FR-012), and what lets a reopened page show the token again (FR-019).

## Authorisation rule

Same as feature 001: every endpoint is scoped to the session's own anonymous token. These endpoints reject any session still in a pre-`INTERVIEW` state (owned by feature 001) with 409.

## Implementation notes (2026-11-26)

`services/api/openapi.json` is authoritative. Additions and refinements made while implementing:

- **New `POST /sessions/{id}/interview`**: the explicit DEMOGRAPHICS → INTERVIEW handoff (T036). It returns `{status, prompt, elapsed_seconds, time_limit_seconds}`. Called again, it re-issues the current prompt (or returns the recap/token if the session has moved on). `POST /turns` before this returns 409.
- **`Prompt.audio_base64`** is omitted when the speech provider produces no audio (dev). The app then uses browser speech synthesis. `audio_url` is not used: synthesised replies are returned inline, and repeated lines are cached server-side.
- **Token responses** return `token`, `token_caption` (the readout in the session language) and `token_audio_base64`, in place of `token_audio_url`.
- **`POST /turns` (tap)** answers with 422 `tap_not_offered` unless the last prompt offered taps.
- **`GET /sessions/{id}`** returns the 002 fields as `null` (not omitted) before the interview, so feature 001's fields keep their shape.
- **`urgent_alert`** is also set when the patient says they feel very unwell (`intents.feels_very_unwell`); rule-based urgent flags arrive with feature 003.
