# Feature Specification: QR Entry, Consent & Doctor Selection

**Feature Branch**: `001-qr-entry-consent`

**Created**: 2026-11-20

**Status**: Draft

**Input**: User description: "Need to create a voice based pre doc where the patient provides the symptoms before meeting the doctor then the doctor would get the summary of it" — scoped to feature 001 of `PREDOC_DEVELOPMENT_OBJECTIVE.md` §6 (QR entry, consent & doctor selection), the gate every intake must pass through first.

## Clarifications

### Session 2026-11-20

- Q: What should happen when a patient opens the doctor-selection step and the hospital currently has zero doctors eligible to appear in the list (none active, visible, and published yet)? → A: Show the same "no doctors available — ask at the registration desk" message and end the session, identical to the existing "I don't know" path.
- Q: What's the measurable target for SC-002 ("a patient can go from scanning the QR code to a confirmed doctor selection without needing help from hospital staff, in every supported language")? → A: ≥90% of sessions reach a confirmed doctor selection with zero recorded staff-assist events.
- Q: What's the minimum test-fixture requirement for validating SC-004's "representative test set of doctor names and mispronunciations"? → A: At least 5 spoken variants per doctor (natural mispronunciations, nicknames, accents), covering every active doctor.
- Q: Should SC-001's 70% target (reaching doctor-selection/interview-start) stay the same as the overall full-intake completion metric, or be set higher since it's an earlier, easier milestone? → A: Raise it to ≥85%, since reaching doctor-selection is an earlier, easier milestone than full completion.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Start intake with no app, login or form (Priority: P1)

As a patient waiting in a crowded OPD queue, I scan the hospital's QR code, hear a consent message in my own language, and agree by voice or by tapping, so that intake begins with nothing to install, nothing to type, and nothing I can't understand.

**Why this priority**: Nothing else in the system matters if a patient can't clear this first gate with no friction — this is the entry point for every other feature.

**Independent Test**: Can be fully tested by opening the hospital's QR-code link on an Android phone and confirming the page opens with no login, plays a consent message, and correctly handles both an accept and a decline — independent of anything downstream.

**Acceptance Scenarios**:

1. **Given** the hospital QR poster, **When** a patient scans it on an Android phone, **Then** the intake page opens without any login or app install, and a consent message plays in the detected or chosen language.
2. **Given** the consent message has played, **When** the patient says "no" (or its equivalent) or taps decline, **Then** no audio is recorded or uploaded, and the patient hears that they can see the doctor as usual.
3. **Given** a session that was started the previous day, **When** the patient reopens the same link today, **Then** they are told to scan the QR code again.
4. **Given** a patient scanning a second time on the same phone, **When** they start a new scan, **Then** a new, independent session is created, so one phone can serve several family members in turn.

---

### User Story 2 - Choose the doctor you're visiting (Priority: P2)

As a patient who has consented, I want to pick the doctor I'm here to see — by typing part of their name or by saying it — so that the interview uses that doctor's own questions and only that doctor ever sees my summary.

**Why this priority**: Routing to the right doctor's question set and inbox is what makes every later feature (voice intake, red flags, summary) usable; it has no value without Story 1 but is the very next hard gate.

**Independent Test**: Given an already-consented session, search for a doctor by typed partial name and by spoken name, confirm a match, and verify the session is linked to that doctor.

**Acceptance Scenarios**:

1. **Given** the patient has consented, **When** they type part of a doctor's last name into the search box, **Then** a matching "Name · Department · Room" entry is shown, and tapping and confirming it links the session to that doctor.
2. **Given** the patient has consented, **When** they say the doctor's name instead of typing, **Then** the closest matching doctors are shown and read aloud, and the choice is confirmed before the intake continues.
3. **Given** the patient doesn't know who they're seeing, **When** they choose "I don't know", **Then** they are told to ask at the registration desk and scan again.
4. **Given** the hospital's doctor list, **When** it is built, **Then** it includes only doctors with active accounts who have already published a question set, sorted by name.

---

### User Story 3 - Someone else answers, or consent can't be given directly (Priority: P3)

As a caregiver (parent, guardian or family member) speaking for a patient who is a minor or who can't answer for themselves, I want the system to address consent and every question to me as the caregiver, so that the intake still happens and the doctor knows who actually answered.

**Why this priority**: This is not the common case, but it is a consent-compliance and safety path that must work correctly for the product to be usable at all for children, very elderly patients, or anyone who can't speak for themselves.

**Independent Test**: Start a session, declare "speaking for someone else," provide the relation, and verify the resulting record shows who answered.

**Acceptance Scenarios**:

1. **Given** the speaker says they are speaking for their young child, **When** the parent gives consent, **Then** the intake continues with questions about the child, and the record shows "Answered by: parent".
2. **Given** a patient who cannot understand or speak for themselves and no accompanying family member is present, **When** this is detected, **Then** the system tells them to see the doctor as usual instead of continuing.

---

### Edge Cases

- What happens when the patient's spoken language can't be confidently detected (e.g. two closely related languages)? The system asks the patient to choose between the top two candidates and also offers a manual picker of every supported language at any time.
- What happens when a spoken doctor name doesn't match anyone well? The patient is told the name wasn't found and is pointed to the searchable list instead.
- What happens when the session has expired (past midnight local time on the day it started)? The patient is told to scan the QR code again; nothing from the expired session carries forward.
- How does the system handle a patient who is under 18, or otherwise can't consent for themselves, with no guardian present? They are told to see the doctor as usual; no data is collected.
- What happens when a patient has no smartphone or mobile data? Out of scope for this feature — they see the doctor as usual, or a family member's phone is used instead (see Assumptions).
- What happens when no doctors are currently eligible to appear in the list (none active, visible, and published yet)? The patient is shown the same "ask at the registration desk, scan again" message as the "I don't know" path (see Clarifications, 2026-11-20).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** (ENT-FR-001): When a patient scans the hospital QR code, the system MUST open the intake page and create a new intake session for that hospital, with no login or app install required.
- **FR-002** (ENT-FR-002): The system MUST detect the patient's spoken language from their first sentence, across every supported language; when confidence is low between two close languages, it MUST ask the patient to pick between the top two, and MUST always offer a manual picker of every supported language, each named in its own script with a spoken name, usable at any time.
- **FR-003** (ENT-FR-003): Before recording anything, the system MUST play a consent message, in the chosen language, covering what the product does, that only the chosen doctor will see the result, that data is deleted automatically after 6 months, and that conversation text may be processed by an AI service outside the patient's country under no-training terms.
- **FR-004** (ENT-FR-004): The system MUST accept consent either by voice or by tapping a large button, and MUST store a consent record (language, consent text version, time, method).
- **FR-005** (ENT-FR-005): If the patient declines consent, the system MUST NOT record anything, and MUST tell them they can see the doctor as usual.
- **FR-006** (ENT-FR-006): Before consent, the system MUST ask whether the speaker is the patient or is speaking for someone else; if for someone else, every later question MUST be addressed to the speaker as caregiver, and the eventual summary MUST record who answered (e.g. "Answered by: mother").
- **FR-007** (ENT-FR-007): For a patient under 18, or one who cannot understand or speak for themselves, the system MUST require a parent, guardian, or accompanying family member to give consent and answer on their behalf; if no such person is present, the system MUST direct them to see the doctor as usual instead of continuing.
- **FR-008** (ENT-FR-008): After consent, the system MUST ask for the patient's name, age and sex by voice, with a tap/number-entry fallback.
- **FR-009** (ENT-FR-009): A session MUST expire at midnight local time on the day it started; an expired link MUST tell the patient to scan the QR code again.
- **FR-010** (ENT-FR-010): Each new scan MUST start a new, independent session, so one phone can be used for more than one family member, one after another.
- **FR-011** (ENT-FR-011): The consent message and every patient-facing screen MUST always include an instruction to tell hospital staff immediately if the patient feels very unwell, rather than waiting on the system. *(2026-11-29 amendment: removed from this build at the user's explicit request — the always-on banner was judged clutter for a presentation demo. The separate, conditional red urgent-alert banner (FLG-FR-009), shown once a red flag actually fires, is unaffected and still appears. This is a real reduction in a safety instruction, not a cosmetic one — flagged here rather than silently dropped; see the constitution's "Current Deployment Mode.")*
- **FR-012** (ENT-FR-012): After consent, the system MUST ask, by voice and on screen, which doctor the patient is here to see, and MUST show a searchable list of all active doctors at that hospital, each showing name, department and room number (if given), sorted by name.
- **FR-013** (ENT-FR-013): The patient MUST be able to search for their doctor either by typing part of the doctor's name or department, or by saying the doctor's name; a spoken name MUST be matched to the closest doctors in the list, and the patient MUST confirm one by tapping or saying "yes".
- **FR-014** (ENT-FR-014): The system MUST read the chosen doctor back to the patient for confirmation (name, department, room) and MUST NOT proceed until the patient confirms.
- **FR-015** (ENT-FR-015): The session MUST store the chosen doctor's identity; the interview MUST then use only that doctor's published questions and red-flag rules, and the resulting summary MUST go only to that doctor.
- **FR-016** (ENT-FR-016): If the patient does not know which doctor they are seeing, the system MUST offer an "I don't know" option that tells them to ask at the registration desk and scan again; the doctor list MUST only include doctors whose accounts are active and who have published a question set.
- **FR-017** (added 2026-11-20 clarification): If no doctors are currently eligible to appear in the list, the system MUST show the patient the same message as the "I don't know" path (FR-016), directing them to ask at the registration desk and scan again.

### Key Entities *(include if feature involves data)*

- **Hospital**: One physical site reachable through a single QR code; has a name, a set of supported languages, and a default local language that sets greeting order.
- **Doctor (patient-facing read model)**: A named, active, visible entry a patient can choose from; shows department and room; is the sole destination for one chosen intake session and its eventual summary.
- **Intake Session**: One patient's single visit; tracks the chosen language, the chosen doctor, who is answering (patient or caregiver, and the caregiver's relation), and the session's start/expiry time.
- **Consent**: The language, wording version, method (voice or tap), and timestamp of a patient's agreement (or decline) to proceed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: At least 85% of patients who scan the QR code and begin the consent step go on to complete doctor selection and reach the start of the interview — a higher bar than the overall full-intake completion metric, since this is an earlier and easier milestone.
- **SC-002**: At least 90% of sessions reach a confirmed doctor selection with zero recorded staff-assist events, in every supported language.
- **SC-003**: A patient who declines consent, who can't consent for themselves with no caregiver present, or who doesn't know their doctor, is always given a clear next step (see the doctor as usual, or ask at the desk) rather than being left stuck.
- **SC-004**: Spoken doctor-name search correctly surfaces the intended doctor among its top matches for common name variations and mispronunciations, verified against a test set covering at least 5 spoken variants (natural mispronunciations, nicknames, accents) per active doctor.

## Assumptions

- Each hospital has exactly one QR code/poster and one entry point for this POC; moving a patient's session to a different doctor after the fact is out of scope.
- There is no staff-side alert system in this POC; "tell the hospital staff now" is a message shown and spoken to the patient only.
- Patients without a smartphone or mobile data are expected to see the doctor as usual, or borrow a family member's phone; a shared/kiosk device mode is out of scope.
- Repeat visits are not linked across sessions — each scan is an independent intake, even for a returning patient.
- The product supports a fixed, known set of Indian languages (including speech that mixes a language with English or with another Indian language); adding further languages is a future change, not part of this feature.
