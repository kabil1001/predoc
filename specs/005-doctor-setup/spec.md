# Feature Specification: Doctor Question & Red-Flag Setup

**Feature Branch**: `005-doctor-setup`

**Created**: 2026-11-20

**Status**: Draft

**Input**: User description: "Need to create a voice based pre doc where the patient provides the symptoms before meeting the doctor then the doctor would get the summary of it" — scoped to feature 005 of `PREDOC_DEVELOPMENT_OBJECTIVE.md` §6 (each doctor's own login, questions and red-flag rules).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign up, get a starting question set, edit and publish it (Priority: P1)

As a doctor, I want to create my own account, start from a ready-made set of questions and red-flag rules for my department, edit them to match how I take a history, and publish them when I'm ready, so that the voice intake matches my own practice from day one.

**Why this priority**: Nothing in features 002–004 can run for a given doctor until they have signed up and published at least a starting set — this is the foundation the rest of the product depends on per doctor.

**Independent Test**: Sign up a new doctor account with a valid hospital code, confirm a personal copy of the department starter set appears as a draft, edit one question, publish, and confirm the published version is now what drives new intakes for that doctor only.

**Acceptance Scenarios**:

1. **Given** a doctor signs up with a valid hospital code, **When** the account is created, **Then** the doctor receives their own copy of their department's starter question set and red-flag rules, editable only by them.
2. **Given** the doctor adds a new question and saves it, **When** a patient starts an intake before the doctor publishes, **Then** the new question is not asked — only published content reaches patients.
3. **Given** a logged-in doctor with unpublished edits, **When** they click publish, **Then** the draft becomes their published set, recording their name, registration number and the time, and new intakes from patients who choose this doctor use this version.
4. **Given** a patient is already mid-intake, **When** the doctor publishes a change, **Then** that patient's in-progress intake finishes using the question set it started with.
5. **Given** two doctors in the same department, **When** one publishes a new question, **Then** patients who choose the other doctor are not asked it — each doctor's set is completely independent.
6. **Given** someone attempts to sign up without a valid hospital code, **When** they submit the form, **Then** the account is not created.

---

### User Story 2 - Build red-flag rules without writing code (Priority: P2)

As a doctor, I want to create and edit my own red-flag rules using a simple form (not code), with one of three types, so that I control exactly what gets flagged for my patients beyond the engineer-provided starting set.

**Why this priority**: This is what lets feature 003 reflect each doctor's own clinical judgment rather than a one-size-fits-all rule set; it depends on Story 1's account and starter-set mechanism already existing.

**Independent Test**: Build a rule referencing two existing questions with an AND condition and a message, save it as a draft, publish it, and confirm it behaves as feature 003 expects (correct type, correct message, correct evidence).

**Acceptance Scenarios**:

1. **Given** a rule that depends on a question the doctor then turns off, **When** the doctor tries to publish, **Then** publishing is blocked with a warning that names the affected rule.
2. **Given** the doctor tries to turn off one of the fixed safety-minimum questions (e.g. allergies), **When** they attempt it, **Then** the system does not allow it and explains that it is part of the safety minimum.

---

### User Story 3 - Control how you appear to patients, in their own language (Priority: P3)

As a doctor, I want my name, department and room shown accurately to patients (with the ability to hide myself when on leave), and I want my English question wording automatically translated into every supported language with a way to listen to and fix the translation, so that patients see accurate information and hear natural-sounding questions.

**Why this priority**: This rounds out the doctor-facing experience and is required for features 001 and 002 to work correctly in every language, but is naturally the last piece a doctor touches after their question set and rules exist.

**Independent Test**: Toggle the "show me in the patient list" switch off and confirm the doctor disappears from feature 001's doctor list; separately, edit a translated question's wording for one language and confirm the edited version plays back.

**Acceptance Scenarios**:

1. **Given** a doctor writes a new question in English, **When** it is saved, **Then** the system automatically produces wording for every supported language, each with a way to preview it by voice and a way for the doctor to edit it.
2. **Given** a doctor switches off "show me in the list", **When** a patient opens the doctor list, **Then** that doctor no longer appears as an option.

---

### Edge Cases

- What happens if a doctor's draft has never been published at all? New patients cannot choose that doctor until at least one version has been published.
- What happens to a rule that references a question which gets deleted rather than just disabled? The same publish-blocking validation applies, naming the affected rule.
- How does the system keep two doctors in the same department from interfering with each other? Each doctor's copy of the starter set, once created, is entirely their own — edits by one never affect another's set, published or draft.
- What happens if the doctor disagrees with an auto-generated translation? They can listen to it and edit the wording for that language without needing anyone else's approval in this POC.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** (CFG-FR-001): When a doctor signs up, the system MUST give them their own copy of their department's starter question set and red-flag rules, editable only by them; one doctor's changes MUST NEVER affect another doctor's set.
- **FR-002** (CFG-FR-002): The doctor MUST write question wording in English; the system MUST automatically produce wording in every supported language with a voice preview for each, and the doctor MUST be able to listen to and edit any of the generated wording.
- **FR-003** (CFG-FR-003): Edits MUST be saved as a draft; nothing reaches patients until the doctor explicitly publishes.
- **FR-004** (CFG-FR-004): Any doctor with login credentials MUST be able to publish their own set without needing a separate approver; each publish MUST record the publishing doctor's name, medical registration number, and the time.
- **FR-005** (CFG-FR-005): Each publish MUST replace the doctor's previously published set; intakes already in progress MUST finish using the set they started with.
- **FR-006** (CFG-FR-006): The intake conversation MUST ask only the questions and follow-ups in the doctor's published set; a question MAY be rephrased for clarity but its meaning MUST be preserved.
- **FR-007** (CFG-FR-007): A fixed safety minimum (current medicines, allergies, and pregnancy for patients in the relevant age/sex range) MUST NEVER be removable or able to be turned off; its wording MAY be changed.
- **FR-008** (CFG-FR-008): Publishing MUST be blocked if any red-flag rule depends on a question that is turned off or removed, and the resulting warning MUST name the affected rule.
- **FR-009** (CFG-FR-010): Doctors MUST sign themselves up with individual credentials and a valid hospital-issued code; each account MUST belong to exactly one hospital and department and MUST receive a unique identifier used to log in (alongside email). An account MUST be deactivatable if needed.
- **FR-010** (CFG-FR-013): The patient-facing doctor list MUST be built from doctor accounts: a session stores which doctor was chosen, and the name, department and room shown come from that doctor's own profile; profile changes MUST be reflected immediately, and hidden or deactivated doctors MUST NOT appear.

### Key Entities *(include if feature involves data)*

- **Doctor Account**: One doctor's login identity — name, department, room, visibility, and active/deactivated status.
- **Question Set Version**: One doctor's draft, published, or retired collection of questions and red-flag rules at a point in time, with who published it and when.
- **Question**: One item in a question set — its wording, its automatic translations, whether it's required/enabled/locked, and any condition on who it applies to (e.g. age or sex).
- **Red-Flag Rule**: One doctor-owned rule (see feature 003) — its type, the question(s) it depends on, and its message — built and edited through a simple form rather than code.
- **Starter Set**: The ready-made question set and red-flag rules for a department, copied to each new doctor in that department at sign-up.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new doctor can sign up, review their starter set, make at least one edit, and publish — entirely on their own, without engineering help.
- **SC-002**: 100% of attempts to publish a rule that depends on a disabled or missing question are blocked, with a message naming the specific rule.
- **SC-003**: 100% of attempts to disable a safety-minimum question are prevented, with an explanation shown to the doctor.
- **SC-004**: Every doctor participating in the pilot has published their own question set and red-flag rules before patients begin using the product.
- **SC-005**: A doctor's profile change (name, room, or visibility) is reflected in the patient-facing doctor list without any delay a patient would notice.

## Assumptions

- The POC covers a single department (General Medicine) and a single starter set; support for additional departments is out of scope.
- There is no translation-review workflow, no version history/rollback of question sets, and no "try it as a patient" test mode in the POC — these are explicitly deferred.
- Doctor sign-up is self-service, gated only by a hospital-issued code; there is no separate admin console or approval step for an individual doctor's own content in the POC.
- Question sets are not shared across doctors, even within the same department — each doctor's set is independent from the moment it is copied from the starter set.
