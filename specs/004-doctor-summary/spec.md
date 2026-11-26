# Feature Specification: Doctor Summary

**Feature Branch**: `004-doctor-summary`

**Created**: 2026-11-20

**Status**: Draft

**Input**: User description: "Need to create a voice based pre doc where the patient provides the symptoms before meeting the doctor then the doctor would get the summary of it" — scoped to feature 004 of `PREDOC_DEVELOPMENT_OBJECTIVE.md` §6 (the one-screen clinical summary the doctor sees).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Understand a patient from one screen in about 10 seconds, red flags first (Priority: P1)

As a doctor seeing well over a hundred patients a day, I want to open a patient's summary and immediately see anything dangerous at the top, followed by a compact snapshot of who they are and what's wrong, so that I spend the consultation making decisions instead of asking basic questions.

**Why this priority**: This is the entire value proposition of the summary feature — without a fast, flag-first read, none of the other, more detailed sections matter.

**Independent Test**: Open a completed intake that has at least one flag of each type and confirm the flag banner and the snapshot line are both visible together without scrolling, on both a laptop-sized screen and a phone-sized screen.

**Acceptance Scenarios**:

1. **Given** a patient's intake has an urgent flag, a history flag and a safety flag, **When** the doctor opens the summary, **Then** the flags are shown in the order urgent, history, safety, each with a one-line reason and what the patient said in English, and this banner along with the snapshot and the patient's concern are visible without scrolling on both a typical laptop screen and a typical phone screen.
2. **Given** a patient has lost their token, **When** the doctor searches by the patient's name and age, **Then** the matching intake from today is found.

---

### User Story 2 - See the facts that help diagnosis, not a raw transcript (Priority: P2)

As a doctor, I want the complaint details, the key positive and negative findings, and the relevant background organized clearly (not a wall of question-and-answer text), so that I can quickly build a clinical picture.

**Why this priority**: This is what makes the summary clinically usable rather than just a faster way to read a transcript; it depends on Story 1's layout existing but is independently verifiable against a given set of findings.

**Independent Test**: Given a session with a symptom, a positive associated finding, and a negative associated finding, confirm the summary shows the complaint block, a checked positive, and a crossed-out negative, each traceable to where the patient said it.

**Acceptance Scenarios**:

1. **Given** the patient reported a symptom along with one associated symptom present and one explicitly absent, **When** the doctor opens the summary, **Then** the present finding is shown as a check and the absent one as a cross, both clearly labeled.
2. **Given** a specific item in the complaint block or background section, **When** the doctor clicks it, **Then** the full conversation opens at the exact turn where the patient said it.
3. **Given** an intake that stopped before some required information was collected, **When** the doctor opens it, **Then** the summary shows what was collected and clearly lists what's missing.

---

### User Story 3 - Read the full conversation only when needed, always in English (Priority: P3)

As a doctor, I want the complete conversation available with one click when I need to double-check something, and I want everything I read to be in English regardless of what language the patient spoke, so that the default view stays fast but nothing is hidden from me.

**Why this priority**: This preserves trust and auditability without slowing down the common case; it's valuable on its own once the summary exists, independent of how detailed the structured sections above it are.

**Independent Test**: Open a summary generated from a non-English conversation and confirm every visible section is in English by default, with the full conversation collapsed until explicitly opened.

**Acceptance Scenarios**:

1. **Given** a patient completed intake in a non-English language, **When** the doctor opens the summary, **Then** every section is in English, including flags and the patient's stated concern.
2. **Given** a summary is open, **When** the doctor clicks "show full conversation", **Then** the complete conversation is shown in English, with the original language and per-turn audio available only behind an explicit toggle.
3. **Given** any completed intake, **Then** the summary never contains a condition name presented as a diagnosis or a possibility, anywhere on the screen.

---

### Edge Cases

- What happens when the doctor opens an intake that never finished? The summary is built from whatever was collected, with everything missing clearly listed rather than silently omitted.
- What happens when the patient's conversation included small talk or repeated phrases? Those are left out of the structured sections, but remain visible in the full conversation if the doctor opens it.
- What happens on a small phone screen? The same ordered sections stack vertically, with the flag banner, snapshot and patient's concern still visible without scrolling.
- How is it made clear the summary could be wrong or incomplete? A fixed disclaimer is always shown at the bottom of the summary.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** (SUM-FR-001): Each doctor MUST log in with their own credentials and MUST only be able to see summaries for their own patients; sessions MUST time out after a fixed period of inactivity.
- **FR-002** (SUM-FR-002): The system MUST show the doctor today's intakes from patients who chose them, including token, name, age/sex, status, and highest flag, with patients who have flags listed first and the rest ordered by time.
- **FR-003** (SUM-FR-003): The doctor MUST be able to find a patient by token number, or by name and age if the token is lost; an opened summary MUST be marked as seen.
- **FR-004** (SUM-FR-004): The summary MUST present, in a fixed top-to-bottom order: a red-flag banner (A), a clinical snapshot (B), the patient's concern (C), presenting complaints (D), key positives and negatives (E), relevant background (F), gaps (G), and the full conversation (H, collapsed by default). The summary MUST work on desktop, tablet and phone, and sections A–C MUST be visible without scrolling on both a typical laptop screen and a typical phone screen, stacking in the same order on a phone.
- **FR-005** (SUM-FR-005): Sections A–G MUST contain only clinically relevant facts; small talk, repetition and filler words MUST be left out of these sections without ever removing them from the full conversation (H).
- **FR-006** (SUM-FR-006): Every item shown in sections A–F MUST link to the exact turn in the full conversation where the patient said it.
- **FR-007** (SUM-FR-007): The full conversation (H) MUST be collapsed by default, open with one click, and be shown in English; the original-language text and audio MUST be available only behind an explicit "show original language" toggle.
- **FR-008** (SUM-FR-008): The summary MUST always be in English, regardless of what language the patient spoke; sections A–G MUST use clear everyday clinical language, any quote from the patient MUST be shown as an English translation, and no non-English text MUST appear in sections A–G. Patient names MUST be written in English letters.
- **FR-009** (SUM-FR-009): If the intake is not complete, the summary MUST show what was collected and MUST list what is missing in the gaps section.
- **FR-010** (SUM-FR-010): The summary MUST NEVER contain a diagnosis, a list of possible conditions, or treatment suggestions.
- **FR-011** (SUM-FR-011): A summary MUST open quickly enough that the doctor experiences no meaningful delay between selecting a patient and seeing their summary.
- **FR-012** (SUM-FR-013): The summary MUST always display a fixed footer disclaimer that it reflects only what the patient reported, may be incomplete, and is not a substitute for clinical assessment.

### Key Entities *(include if feature involves data)*

- **Summary**: The generated, English-only document for one completed or in-progress intake, made up of sections A–H, each item tied back to its source turn(s).
- **Clinical Snapshot**: The one-line summary of age/sex, main complaints with duration, and the most important background facts.
- **Patient's Concern**: What the patient said they're most worried about and hope for, translated into English.
- **Gaps**: The list of items that were marked unclear, not answered, or not asked, together with whether the intake finished.
- **Today List Entry** (per doctor): A row representing one of a doctor's patients for the current day — token, name, age/sex, status, and highest flag — used to prioritize who the doctor opens first.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A doctor can understand a patient's situation — key flags, snapshot, and concern — within about 10 seconds of opening the summary, without scrolling, on both a desktop/tablet and a phone.
- **SC-002**: A summary opens with no noticeable delay after the doctor selects a patient.
- **SC-003**: Most participating doctors report, at the end of a pilot period, that the summary saves them time and captures the key facts they need.
- **SC-004**: A doctor can locate any patient they're looking for — by token, or by name and age when the token is lost — among that day's intakes.
- **SC-005**: Across a sample of completed summaries, none contains a diagnosis, a list of possible conditions, or a treatment suggestion.

## Assumptions

- The summary is generated from findings and flags produced by features 002 and 003; this feature governs how that information is laid out, translated and presented, not how it is extracted.
- There is no mechanism in this POC for a doctor to edit the summary itself, or for a patient to rate it — both are explicitly out of scope for the POC.
- A doctor's "today" list refreshes periodically rather than updating instantly; near-real-time is acceptable for the POC.
- Audio playback of original patient speech is a secondary, opt-in feature behind the original-language toggle, not part of the default reading experience.
