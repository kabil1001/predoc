# Quickstart: QR Entry, Consent & Doctor Selection

**Feature**: 001-qr-entry-consent | **Date**: 2026-11-20

A runnable way to prove this feature works end to end, once implemented. See [data-model.md](./data-model.md) for field definitions and [contracts/patient-api.md](./contracts/patient-api.md) for the exact request/response shapes referenced below.

## Prerequisites

- `services/api` running locally against a seeded database with: one hospital (`city-general`, per `PREDOC_PROTOTYPE_BUILDER_PROMPT.md` §2), at least 2 active doctors with a published question set, and at least 1 inactive or unpublished doctor (to prove exclusion).
- `apps/patient-web` running locally, pointed at that API.
- The acceptance tests generated from `spec.md`'s Gherkin scenarios (`services/api/tests/acceptance/001_*.feature`) passing locally — this quickstart exercises the same flow through the real UI, not just the API.

## Scenario A — Happy path: scan, consent, pick a doctor by typing

1. Open the patient app at the seeded hospital's entry URL (simulates the QR scan).
2. Confirm the page opens with no login prompt and plays a consent message.
3. Tap "Yes" to consent (or say the local word for "yes" if testing by voice).
4. Confirm microphone permission is requested only now, not before.
5. In the doctor search box, type part of a seeded doctor's last name.
6. Confirm the matching "Name · Department · Room" result appears; tap it and confirm.
7. Confirm the app reads back the chosen doctor's name/department/room before continuing.
8. Give a name, age and sex (by voice or the fallback fields).
9. **Expected outcome**: the session now has `status = DEMOGRAPHICS` and a `doctor_id` matching the chosen doctor (verify via `GET /sessions/{id}`).

## Scenario B — Decline consent

1. Repeat steps 1–2 above.
2. Say or tap "No" at the consent step.
3. **Expected outcome**: the app shows the "see the doctor as usual" message; `GET /sessions/{id}` shows `status = DECLINED`; no audio or transcript exists for the session.

## Scenario C — Doctor chosen by voice

1. Repeat steps 1–3 of Scenario A.
2. At the doctor-selection step, say a seeded doctor's name (including a deliberately mispronounced variant) instead of typing.
3. **Expected outcome**: up to 3 ranked candidates are shown and read aloud; confirming one produces the same `doctor_id`-locked state as Scenario A.

## Scenario D — Doctor not known

1. Repeat steps 1–3 of Scenario A.
2. At the doctor-selection step, choose "I don't know".
3. **Expected outcome**: the app tells the patient to ask at the registration desk and scan again; the session does not advance to `DOCTOR_SELECT`.

## Scenario E — Expired session

1. Seed or fast-forward a session's `started_at` to the previous day.
2. Reopen that session's link.
3. **Expected outcome**: `GET /sessions/{id}` returns 410; the app tells the patient to scan the QR code again.

## Scenario F — Caregiver speaking for a minor

1. Repeat steps 1–2 of Scenario A.
2. At the speaker-role step, indicate "speaking for someone else" and give a relation (e.g. "son").
3. Complete consent and doctor selection as the caregiver.
4. **Expected outcome**: the session's `speaker_role = caregiver` and `caregiver_relation` is recorded; this value is what feature 004's summary later renders as "Answered by: <relation>".

## Tear-down

No manual cleanup is required — sessions created by this quickstart fall under the same `delete_after` retention job as real sessions (Constitution Article V) and will purge automatically; for immediate local cleanup, truncate the seeded test hospital's session rows.
