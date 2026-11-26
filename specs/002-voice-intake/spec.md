# Feature Specification: Voice Intake Conversation

**Feature Branch**: `002-voice-intake`

**Created**: 2026-11-20

**Status**: Draft

**Input**: User description: "Need to create a voice based pre doc where the patient provides the symptoms before meeting the doctor then the doctor would get the summary of it" — scoped to feature 002 of `PREDOC_DEVELOPMENT_OBJECTIVE.md` §6 (the voice conversation that collects symptoms and history).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Describe the problem in your own words and language (Priority: P1)

As a patient, I describe my problem by speaking freely in my own language (including speech that mixes in English or another Indian language), and the system replies by voice and captions in that same language, asking me one short question at a time, so that I don't need to read, type, or know medical terms.

**Why this priority**: This is the core value of the whole product — a patient who can only do this one thing already gets a usable, voice-only conversation; everything else refines what's captured from it.

**Independent Test**: Speak a free-form complaint in a mixed-language sentence and confirm the reply comes back by voice and caption in the same language, with one short follow-up question.

**Acceptance Scenarios**:

1. **Given** a patient who has consented and chosen a doctor, **When** the patient describes fever and chest pain in a sentence that mixes their language with English, **Then** both symptoms are recognized as findings, and the next spoken question is in the same language.
2. **Given** the patient asks what disease they have or whether it's serious, **When** this happens at any point, **Then** the system replies with a fixed line that the doctor will explain, and never names a condition.
3. **Given** the patient says "repeat" or "I don't know" in their own language, **When** this is detected, **Then** the system responds appropriately (repeats the last question, or moves on) in every supported language.

---

### User Story 2 - Capture the structured detail and pertinent negatives a doctor needs (Priority: P2)

As a patient, when I mention a symptom, I'm asked the follow-up details and related-symptom checks the doctor cares about for that symptom — not a long generic checklist — so the doctor gets organized facts instead of a raw transcript.

**Why this priority**: This is what turns a free-form conversation into something clinically useful; it depends on Story 1 working, but is independently verifiable against a fixed question set and a given transcript.

**Independent Test**: Given a transcript where the patient reports chest pain and is asked the configured follow-ups, verify positive and negative answers are both recorded and linked to the turns they came from, and that an already-answered item (e.g. duration mentioned in the opening sentence) is not asked again.

**Acceptance Scenarios**:

1. **Given** the patient has already said how many days a symptom has lasted, **Then** the system does not ask that duration question again.
2. **Given** the patient has reported chest pain, **When** the system asks about an associated symptom and the patient says "no", **Then** a negative finding is recorded for that symptom, linked to the patient's own words.
3. **Given** the system asks what worries the patient most and hopes for from the visit, **When** the patient answers in their own words, **Then** the answer is recorded as a concern finding, translated into English and linked to the original turn.

---

### User Story 3 - Finish with a usable result even under time pressure or a dropped connection (Priority: P3)

As a patient who might be called in early, interrupted, or lose connection, I still end up with a token number and a usable summary for the doctor, because the most important questions are asked first and my progress is never lost.

**Why this priority**: Real OPD waiting rooms are unpredictable; this guarantees the feature still delivers value even when a session doesn't run to completion.

**Independent Test**: Start an interview, simulate a dropped connection partway through, reopen the link, and confirm the conversation resumes from the last answered question rather than restarting; separately, let the interview run past the time limit and confirm it skips straight to safety questions, concern, and recap.

**Acceptance Scenarios**:

1. **Given** all required questions are answered or marked unclear, **When** the interview ends, **Then** a recap is spoken in the patient's language, followed by a token number shown on screen and read aloud.
2. **Given** a patient's connection drops mid-interview, **When** they reopen the session later the same day, **Then** the conversation resumes from where it stopped rather than starting over.
3. **Given** the interview reaches its hard time limit, **When** this happens, **Then** the system skips directly to any unanswered safety questions, then the concern question, then the recap, and any questions it didn't reach are marked "not asked".

---

### Edge Cases

- What happens when background noise or a mixed voice makes speech hard to recognize? The question is rephrased more simply on the first unclear answer, tap-based options are shown on the second, and the item is marked unclear and skipped on the third.
- What happens when the device or browser can't do speech recognition at all? The whole flow switches to tap-based input while spoken prompts continue to play.
- What happens when the patient brings up a symptom that wasn't asked about? It is still captured and briefly acknowledged, and the system returns to the question it was already asking.
- What happens when the patient corrects something said earlier (e.g. "no, actually two days, not three")? The new answer replaces the old one; both are kept, with the earlier one marked as superseded.
- What happens when the patient's answer doesn't match the question asked at all? The off-topic information is still recorded, briefly acknowledged, and the pending question is asked again.
- How does the system handle a patient asking about medicine ("should I stop my tablet?")? It gives a fixed reply directing them to ask the doctor, and records that the question was asked so the doctor can see it.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** (INT-FR-001): The system MUST accept free speech in every supported language, including speech that mixes a language with English or with another supported language, and regional accents and dialects.
- **FR-002** (INT-FR-002): The system MUST reply by voice in the language the patient used, and MUST show captions of the same reply.
- **FR-003** (INT-FR-003): The system MUST extract findings from free speech (symptom, onset, duration, severity, location, spread, what makes it better or worse), and each finding MUST be linked back to the patient's own words.
- **FR-004** (INT-FR-004): The system MUST ask only the questions in the chosen doctor's published question set, and MUST skip any question the patient has already answered.
- **FR-005** (INT-FR-005): The system MUST ask follow-up questions about symptoms the patient mentions, using only the follow-ups the doctor has configured for that symptom.
- **FR-006** (INT-FR-006): The system MUST always cover current medicines, allergies, pregnancy (when relevant), diabetes, and blood pressure.
- **FR-007** (INT-FR-007): The system MUST ask one short, simple question at a time.
- **FR-008** (INT-FR-008): If speech is unclear, the system MUST ask again up to 2 times, then mark the item "unclear" and move on.
- **FR-009** (INT-FR-009): The system MUST understand "repeat" and "I don't know" (and their equivalents) in every supported language.
- **FR-010** (INT-FR-010): The system MUST NEVER tell the patient a diagnosis, a possible cause, or medicine advice; if asked, it MUST say that the doctor will explain.
- **FR-011** (INT-FR-011): At the end of the interview, the system MUST read back a short recap, let the patient correct it, and then show and speak a token number.
- **FR-012** (INT-FR-012): Progress MUST be saved after every answer, so that if the connection drops the conversation continues from where it stopped.
- **FR-013** (INT-FR-013): The system MUST ask the most clinically important questions first, in this order: main symptoms, then urgent-symptom checks, then safety questions (medicines, allergies, pregnancy), then past history, then the patient's concern.
- **FR-014** (INT-FR-014): For each main symptom, the system MUST ask the structured follow-ups the doctor has configured for it (site, onset, character, spread, associated symptoms, timing/pattern, what makes it worse or better, severity, how it has changed).
- **FR-015** (INT-FR-015): For each main symptom, the system MUST ask the targeted pertinent-negative questions the doctor has configured for it, and MUST record each answer as a positive or a negative finding.
- **FR-016** (INT-FR-016): The system MUST ask the history questions needed to evaluate history red-flag rules: past major illness, past surgery or hospital stays, relevant family history, and tobacco/alcohol use.
- **FR-017** (INT-FR-017): Near the end of the interview, the system MUST ask one short open question about what worries the patient most and what they hope for from the visit, and MUST record the answer in the patient's own words (translated to English).
- **FR-018** (INT-FR-018): The interview MUST aim for a median duration of 5 minutes or less, with a hard limit of 8 minutes; to meet this, the system MUST: ask detailed follow-ups only for symptoms the patient actually mentions, and for at most 3 symptoms (most important first); ask a history question only if it feeds a red-flag rule relevant to a symptom the patient has, or is marked "always ask"; and when the time limit is reached, skip directly to any unanswered safety questions, then the concern question, then the recap, marking skipped items "not asked".
- **FR-019** (INT-FR-019): The token MUST be shown in large numbers on the patient's screen and read aloud twice; it MUST stay on screen and remain available if the patient reopens the page later the same day.

### Key Entities *(include if feature involves data)*

- **Turn**: One spoken exchange in the conversation — the patient's original-language speech, its English translation, and the question (if any) it was a reply to.
- **Finding**: A structured piece of information taken from what the patient said — a symptom detail, a positive, a negative, a background fact, or a concern — each linked to the turn(s) it came from, with a status of answered, unclear, or not asked.
- **Interview Session** (shared with feature 001): The running state of one patient's conversation, including elapsed time, the doctor's question set in use, and progress so far.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The median completed interview takes 5 minutes or less, with no interview exceeding a hard limit of 8 minutes.
- **SC-002**: At least 90% of the time, the system starts its spoken reply within 2.5 seconds of the patient finishing speaking, on a typical mobile connection.
- **SC-003**: The intake page is ready to use within 5 seconds on a mid-range phone on a weak mobile connection.
- **SC-004**: At least 70% of patients who start the voice interview finish it.
- **SC-005**: Speech is understood accurately enough, in each supported language, to be validated against a benchmark set of recorded real-world clinical conversations before launch.

## Assumptions

- The questions and follow-ups this feature asks come entirely from the chosen doctor's published question set (feature 005); this feature governs the conversation flow and timing, not the clinical content itself.
- There is no real-time streaming transcript in the POC; the experience is turn-based (patient speaks, system replies), not a live two-way stream.
- Everyday, non-medical vocabulary (local words for fever, chest, breathlessness, dizziness, vomiting, diarrhoea, diabetes, blood pressure, tablet, etc.) and vague time expressions must be understood, not just formal medical terms.
- Mobile data use for one complete intake is expected to stay small (a few megabytes), given many patients are on limited or shared data plans.
