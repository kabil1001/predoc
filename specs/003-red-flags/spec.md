# Feature Specification: Red Flags (Urgent Symptoms, History, Safety)

**Feature Branch**: `003-red-flags`

**Created**: 2026-11-20

**Status**: Draft

**Input**: User description: "Need to create a voice based pre doc where the patient provides the symptoms before meeting the doctor then the doctor would get the summary of it" — scoped to feature 003 of `PREDOC_DEVELOPMENT_OBJECTIVE.md` §6 (highlighting anything dangerous in current symptoms or past history).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Urgent symptoms are caught and the patient is told to act (Priority: P1)

As a doctor, I want anything that matches an emergency pattern in the patient's current symptoms to be caught immediately and shown at the top of my summary, and I want the patient told right away to inform hospital staff, so that a dangerous presentation is never missed while someone merely waits for their turn.

**Why this priority**: This is the one flag type with real-time safety consequences for the patient while they're still in the waiting area — it has to work correctly before anything else in this feature matters.

**Independent Test**: Report a combination of symptoms matching a known urgent pattern (e.g. chest pain with spreading and sweating) and verify an urgent flag fires, the patient is told by voice to inform staff, and the interview still continues afterward.

**Acceptance Scenarios**:

1. **Given** the patient reports chest pain spreading to the arm along with sweating, **When** these findings are recorded, **Then** an urgent-symptom flag is raised showing what the patient said in plain English, the patient is told in their own language to inform staff now, and the flag appears at the top of the doctor's summary.
2. **Given** an urgent flag has already been raised, **When** an automated secondary check finds no additional concern, **Then** the flag MUST remain in place — automation may add a flag but must never remove one that a rule raised.

---

### User Story 2 - Past history that raises today's risk is surfaced to the doctor (Priority: P2)

As a doctor, I want a flag raised when something in the patient's past history makes their current complaint riskier (e.g. a prior heart attack plus today's chest pain), shown to me only, so that I don't have to rediscover relevant history myself during the short consultation.

**Why this priority**: This is the distinguishing safety net of the product (most patient-facing tools only look at today's symptoms); it depends on history questions being asked (feature 002) but is independently verifiable against a fixed set of history+symptom combinations.

**Independent Test**: Given a patient who reports a qualifying past condition and a matching current symptom, verify a history flag is raised with both facts cited, and that the patient receives no extra spoken alert for it.

**Acceptance Scenarios**:

1. **Given** the patient has reported a current symptom that combines with a qualifying past event (e.g. a previous heart attack) into a known risk pattern, **When** both facts are recorded, **Then** a history red flag is raised describing both facts in plain English, and the patient is not given any additional voice alert for it.

---

### User Story 3 - Prescribing-relevant safety facts are surfaced to the doctor (Priority: P3)

As a doctor, I want to know before I prescribe anything about drug allergies, blood thinners, pregnancy, or other prescribing-relevant facts the patient mentioned, shown to me only, so that I don't repeat questions the patient already answered and don't miss something that changes what I can safely prescribe.

**Why this priority**: This protects the consultation's prescribing decisions specifically; it is the most routine of the three flag types but still safety-critical.

**Independent Test**: Report a qualifying safety fact (e.g. a specific drug allergy or blood thinner use) and verify a safety alert is raised, citing the exact fact, visible to the doctor only.

**Acceptance Scenarios**:

1. **Given** the patient reports taking a blood-thinning medicine, **When** this is recorded, **Then** a safety alert is raised naming the medicine, visible to the doctor only.
2. **Given** the patient reports a drug allergy and its reaction, **When** this is recorded, **Then** a safety alert is raised describing the allergy and the reaction, in plain English.

---

### Edge Cases

- What happens when a patient has flags of more than one type at once? All three are raised independently and shown to the doctor in a fixed order: urgent, then history, then safety.
- What happens if an automated check tries to suggest that a rule-raised flag isn't actually a concern? The rule-raised flag always stands; automation is only ever allowed to add a flag, never remove or downgrade one.
- How is a flag worded if the underlying rule combines history and a current symptom? It must describe exactly what the patient said for both parts, never a diagnosis or named condition.
- What happens if the starter set of rules hasn't yet been reviewed by a clinician? No rule reaches real patients until a clinician has signed off on the starter set.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** (FLG-FR-001): The system MUST check the red-flag rules against the recorded findings after every patient answer.
- **FR-002** (FLG-FR-002): Rules MUST cover all three flag types and MAY combine past history with current symptoms; each doctor creates, edits and publishes their own rules, and only a doctor's own published rules are used for their patients. Automated checks MAY add a flag but MUST NEVER remove a flag that a rule raised.
- **FR-003** (FLG-FR-003): Each flag MUST have exactly one type — urgent symptom, history red flag, or safety alert — and the doctor's summary MUST show them in that order.
- **FR-004** (FLG-FR-004): Each flag MUST show why it was raised: the rule that matched and what the patient said, in plain English.
- **FR-005** (FLG-FR-005): Flag text MUST describe what the patient said, and MUST NEVER state or imply a diagnosis.
- **FR-006** (FLG-FR-006): When an urgent-symptom flag is raised during the interview, the system MUST tell the patient by voice to inform hospital staff now; history red flags and safety alerts MUST be shown to the doctor only, with no patient-facing alert.
- **FR-007** (FLG-FR-007): The product MUST ship with a starter set of rules that a clinician has reviewed, covering at minimum the known high-risk patterns for all three flag types; each doctor receives their own editable copy of this starter set.
- **FR-008** (FLG-FR-008): History red flags and safety alerts MUST show the specific item they came from, in plain English (e.g. "Patient said: had a heart attack in [year]").
- **FR-009** (FLG-FR-009): When an urgent-symptom flag is raised, the patient's screen MUST show a persistent, clearly visible message to tell hospital staff now, and the spoken message MUST repeat once; the interview MUST then continue, so a summary still reaches the doctor.
- **FR-010** (FLG-FR-010): The system MUST be positioned, in both behavior and patient-facing messaging, as a support tool and not as triage — the hospital remains responsible for triage, and the system MUST NOT diagnose or recommend treatment.

### Key Entities *(include if feature involves data)*

- **Red-Flag Rule**: One doctor-owned, published rule with a type (urgent / history / safety), a condition over recorded findings, and the message shown when it fires.
- **Flag**: One raised instance tied to a session — its type, the rule that fired it (or that it was added by an automated check), the reason, and the exact findings/quotes it cites.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: At least 95% of flags are correctly raised, for each of the three flag types separately, against a clinician-approved set of test cases covering every supported language.
- **SC-002**: No automated check is ever observed removing or downgrading a flag that a rule raised, across the full test set.
- **SC-003**: Every flag shown to a doctor can be traced back to the exact thing the patient said, with no flag text naming a diagnosis or condition.
- **SC-004**: When an urgent flag fires, the patient is told to inform staff within the same turn it was detected, and the interview continues to completion afterward.

## Assumptions

- The actual clinical content of the rules (which combinations trigger which message) is set and maintained by each doctor in feature 005; this feature defines how rules are evaluated and displayed, not their specific clinical logic.
- There is no hospital staff-facing alert system in this POC — an urgent flag only produces a message to the patient, who is expected to tell staff themselves.
- A starter set of rules, covering well-known high-risk patterns (e.g. chest pain with spread/sweating/breathlessness, stroke signs, heavy bleeding, danger signs in pregnancy, fainting/confusion, thoughts of self-harm, relevant past illness combinations, and common prescribing-safety facts), ships for the single department in scope for the POC and must be clinician-reviewed before go-live.
- Formal responsibility for a missed or ignored flag rests with the hospital's existing triage process, which this feature supports but does not replace.
