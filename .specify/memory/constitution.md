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

### V. Protect the Data

Collect only what the summary needs. Encrypt it, keep it in the patient's home region, and delete all patient data automatically after the agreed retention period (6 months for the POC).

### VI. Every AI Output Can Be Checked

Each item in the summary links back to the patient's own words. Nothing in the summary is made up.

### VII. Works on a Basic Phone in the Queue

Runs in a mobile browser on a low-end Android phone over a weak connection, with no app install.

### VIII. Tests First (NON-NEGOTIABLE)

Acceptance criteria become failing tests before the code is written. Starter red-flag rules MUST have test cases a clinician has approved before they reach real patients.

### IX. Each Doctor Owns Their Questions

Every doctor has their own login and their own set of questions and red-flag rules, which they set and publish themselves. Nothing reaches patients until that doctor has published it. Engineers provide a starter set but do not decide the clinical content. A safety minimum (medicines, allergies, pregnancy) cannot be removed.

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

**Version**: 1.0.0 | **Ratified**: 2026-11-17 | **Last Amended**: 2026-11-20
