# PreDoc Constitution

> Transcribed from `PREDOC_DEVELOPMENT_OBJECTIVE.md` §2 (Constitution) and §0.2 (Rules), the project's own top-level objective document. This file did not exist in populated form before `/speckit-plan` needed it as the Constitution Check gate source.

## Core Principles

### I. The Doctor Decides — PreDoc Never Diagnoses

No output to the patient or doctor names a condition or gives medicine advice. Warnings describe *what the patient said* (e.g. "chest pain spreading to left arm"), never a condition (e.g. not "possible heart attack"). PreDoc MAY organise facts the way a clinician would (key positives and negatives, risk factors, most important first) to help the doctor diagnose, but it MUST NEVER name or rank possible conditions.

### II. Voice First

The patient MUST be able to finish intake by voice alone, with no reading or typing required. Typing/tapping is always a fallback, never the primary path.

### III. Patient's Language In, English Out

PreDoc speaks with the patient in the language they speak, including mixed speech such as Hinglish. Everything the **doctor** reads MUST always be in English. A feature is done only when it works in every supported language.

### IV. Consent Before Recording

No audio is recorded or processed until the patient has given consent by voice or by tapping, in their own language, consistent with applicable data-protection law (e.g. India's DPDP Act 2023).

> **Current build (2026-11-29 amendment):** this repository currently has no backend and persists
> nothing — see "Current Deployment Mode" below. Consent here is a local tap-through confirmation
> that gates the demo flow, same as before; it is **not** a durable, auditable consent record.
> Producing a real one requires a real backend, which this project does not currently have.

### V. Protect the Data

Collect only what the summary needs. Encrypt it, keep it in the patient's home region, and delete all patient data automatically after the agreed retention period (6 months for the POC).

> **Current build (2026-11-29 amendment):** this demo persists nothing beyond the current browser
> tab (see "Current Deployment Mode" below). There is no server, so there is nothing to encrypt,
> nothing with a home region, and nothing to delete after a retention period. Encryption, data
> residency and the 180-day deletion guarantee apply only once a real backend is reintroduced.

### VI. Every AI Output Can Be Checked

Each item in the summary links back to the patient's own words. Nothing in the summary is made up.

### VII. Works on a Basic Phone in the Queue

Runs in a mobile browser on a low-end Android phone over a weak connection, with no app install.

### VIII. Tests First (NON-NEGOTIABLE)

Acceptance criteria become failing tests before the code is written. Starter red-flag rules MUST have test cases a clinician has approved before they reach real patients.

### IX. Each Doctor Owns Their Questions

Every doctor has their own login and their own set of questions and red-flag rules, which they set and publish themselves. Nothing reaches patients until that doctor has published it. Engineers provide a starter set but do not decide the clinical content. A safety minimum (medicines, allergies, pregnancy) cannot be removed.

> **Current build (2026-11-29 amendment):** there is no live doctor login or publishing portal
> right now (see "Current Deployment Mode" below). Each doctor's question set is a static,
> engineer-maintained JSON file bundled with the app (`apps/patient-web/src/engine/data/`),
> standing in for what a real doctor would set and publish themselves. The demo-only doctor (Dr.
> Arjun Shah, an 8-question trimmed set) is explicitly exempt from the safety-minimum requirement
> above — it is documented in its own data file as non-compliant and demo-only, never a real
> published set.

## Current Deployment Mode

This repository is currently a **fully static, offline, predetermined-data demo of the
patient-facing conversational flow only** — no database, no backend process, and no network calls
at all (added 2026-11-29; see `apps/patient-web/src/engine/` for the client-side port of the
question planner, offline intent model, doctor voice-match and recap/token logic that used to live
in a FastAPI + Postgres backend, `services/api/`, now removed). It does **not** provide real
session persistence across devices, a durable consent audit record, encrypted retention/deletion,
or doctor-managed content — see the amendments to Articles IV, V and IX above. Reintroducing a
real backend to restore these guarantees is future work, not represented anywhere in the current
build.

The demo doctor's question set (`apps/patient-web/src/engine/data/question-set-demo-chest-pain.json`)
is a flat, unconditional sequence (no symptom-triggered follow-up questions), and FR-008's
unclear-answer retry was reduced from up to 2 retries to none (mark "unclear" and move on
immediately) — both changes to keep a live demo always moving forward in a fixed, predictable
order rather than branching or re-asking a question based on how well free speech parses.

The always-on "tell hospital staff now if you feel very unwell" banner (spec 001's FR-011) was
removed from every screen at the user's explicit request (2026-11-29) — a genuine reduction in a
safety instruction, not a cosmetic one, called out here rather than silently dropped. The separate
conditional red urgent-alert banner, shown only once a red flag actually fires during the
interview, is unaffected.

## POC Scope & Non-Goals

The POC proves the core patient-intake → doctor-summary loop at one hospital, with 2–5 doctors, over 2–4 weeks, across the 11 supported languages (see `PREDOC_DEVELOPMENT_OBJECTIVE.md` §1.3). It will **not** diagnose or suggest a diagnosis, suggest or change medicines, or replace emergency triage by hospital staff. Anything outside this core loop is tracked as Deferred in `PREDOC_DEVELOPMENT_OBJECTIVE.md` §7, not silently added back in during planning or implementation.

## Clinical Content Governance

Clinical content — the actual questions asked and the actual red-flag rules — is **not** signed off through this spec/plan/tasks process. Each doctor sets and publishes their own inside the Doctor app (feature 005). Specs, plans and tasks define *how* that setup, publishing, and rule-evaluation mechanism works; they never hard-code or freeze the clinical content itself beyond the clinician-reviewed starter set.

## Governance

- No code without a spec. Every PR names the requirement ID(s) it covers (e.g. `INT-FR-004`).
- Specs change before code changes.
- Unclear points are marked `[NEEDS CLARIFICATION: question]`, never silently guessed.
- Acceptance criteria are written as Given/When/Then so each one maps to an automated test.
- Specs do not name technologies — tools and frameworks are chosen in `plan.md`, never in `spec.md`.
- Keep it simple: this is a POC. Build only what proves the core loop works.
- This constitution is non-negotiable within `/speckit-analyze` and `/speckit-plan`: a conflict requires adjusting the spec or plan, not diluting a principle. Changing a principle itself requires an explicit, separate amendment to this file.

**Version**: 2.0.0 | **Ratified**: 2026-11-17 | **Last Amended**: 2026-11-29

### Amendment history

- **2026-11-29 (2.0.0, MAJOR — backward-incompatible redefinition of principles IV, V and IX):**
  the database and backend were removed entirely in favor of a fully static, predetermined-data
  client-side demo. Articles IV, V and IX now explicitly describe simulated, not real, guarantees
  for this build (see the inline amendment notes under each, and the new "Current Deployment Mode"
  section). No principle's text was silently diluted — each change is called out in place.
