# PreDoc — Development Objective (Spec-Driven Development)

> **Product:** PreDoc — voice-based pre-consultation for India's crowded clinics and hospitals
> **Scope (POC):** Record the patient's symptoms by voice while they wait, and show the doctor a one-screen summary with the important points first. Each doctor sets and publishes their own questions and red-flag rules.
> **Method:** Spec-Driven Development (SDD). The spec is the source of truth. Code is written from specs, and tests are derived from them.
> **Status:** POC spec v0.4 · 2026-11-17 · Proof of concept: core patient-intake → doctor-summary loop only

---

## 0. How to Use This Document

This file is the **top-level objective and constitution** for the PreDoc **POC**. It defines:

1. **What** we are building and **why**
2. The **principles** every spec, plan and line of code must follow
3. The **five feature specs** for the POC, each with its starting requirements and acceptance criteria
4. The **SDD workflow, templates and folder layout**

### 0.1 The SDD Workflow

```
Constitution ─▶ Specify ─▶ Clarify ─▶ Plan ─▶ Tasks ─▶ Implement ─▶ Verify
 (this doc)     spec.md    resolve    plan.md  tasks.md  tests first   every req ID
                           [NEEDS     contracts/                       has a passing
                           CLARIF.]   data-model                        test
```

| Gate | Output | Answers | Sign-off |
|---|---|---|---|
| **Specify** | `spec.md` | *What* and *why*: user stories and acceptance criteria. No tech choices. | Product + clinical lead |
| **Clarify** | Updated `spec.md` | Every `[NEEDS CLARIFICATION]` is resolved or explicitly deferred | Product |
| **Plan** | **`PREDOC_TECHNICAL_SPEC.md`** (whole system), plus per-feature `plan.md`, `data-model.md`, `contracts/` | *How*: architecture, stack, APIs, data | Tech lead |
| **Tasks** | `tasks.md` | Ordered, testable work items, each linked to a requirement ID | Tech lead |
| **Implement** | Code + tests | Tests written first from the acceptance criteria | Engineers |
| **Verify** | Traceability report | Every requirement ID → test → passing | QA + clinical lead |

> **Clinical content is not signed off in this process.** The actual questions and red-flag rules are content, not code. Each doctor sets and publishes their own **inside the Doctor app** (spec 005). Specs only define how that setup works.

### 0.2 Rules

- **No code without a spec.** Every PR names the requirement ID(s) it covers (e.g. `INT-FR-004`).
- **Specs change before code changes.**
- **Unclear points are marked, never guessed.** Write `[NEEDS CLARIFICATION: question]` inline.
- **Acceptance criteria are written in Given/When/Then** so each one maps directly to an automated test.
- **Requirements use EARS syntax** (see §0.3).
- **Specs don't name technologies.** Tools and frameworks are chosen in `plan.md`.
- **Keep it simple. This is a POC.** Build only what proves the core loop works. Anything else goes on the Deferred list (§7).

### 0.3 Requirement Syntax (EARS)

| Pattern | Template |
|---|---|
| Ubiquitous | The `<system>` shall `<response>`. |
| Event-driven | **When** `<trigger>`, the `<system>` shall `<response>`. |
| State-driven | **While** `<state>`, the `<system>` shall `<response>`. |
| Unwanted behaviour | **If** `<condition>`, **then** the `<system>` shall `<response>`. |

---

## 1. Objective

### 1.1 Problem

In a busy Indian OPD, a patient gets about **two minutes** with the doctor (BMJ Open, 67-country study). That isn't enough to explain the problem, the doctor can't take a proper history, and warning signs get missed. Many patients are daily-wage workers, farmers and elderly people with limited literacy, who explain themselves best by speaking in their own language. Meanwhile, they wait for hours in the queue with a phone in hand.

### 1.2 Objective Statement

> While the patient waits, PreDoc **talks with them by voice in their own language** and asks the questions a nurse would ask. When the patient walks in, the doctor sees a **one-screen clinical summary, always in English** whatever language the patient spoke: **red flags from both current symptoms and past history at the top**, then the facts the doctor needs to make a diagnosis (complaints, key positives and negatives, relevant background) and **what the patient is most worried about**. The full conversation text is available if the doctor wants it, but hidden by default. The consultation goes to decisions instead of basic questions. PreDoc never diagnoses. The doctor always decides.

### 1.3 POC Success Criteria

The POC runs at **one hospital** with **2–5 doctors** for **2–4 weeks**.

| ID | What we want to prove | Target | How we check |
|---|---|---|---|
| OBJ-1 | Patients can complete the voice intake | ≥ 70% of those who start finish it | Session data |
| OBJ-2 | Intake is quick enough for the waiting time | Median ≤ 5 min | Session data |
| OBJ-3 | Red flags are caught | ≥ 95% on scripted test cases (all three types) | Test set in `evals/` |
| OBJ-4 | The summary helps the doctor | Most participating doctors say it saves time and captures the key facts | Short interview with each doctor at the end of the POC |

**POC languages (11):** English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi and Odia, including speech that mixes them with English (Hinglish, Tanglish and so on) or with each other. The doctor always reads English.

### 1.4 Non-Goals (POC)

The PreDoc POC will **not** diagnose or suggest a diagnosis, suggest or change medicines, or replace emergency triage by staff. Everything outside the core loop is listed in §7.

---

## 2. Constitution (Principles)

| # | Article | In practice |
|---|---|---|
| **I** | **The doctor decides. PreDoc never diagnoses.** | No output to the patient or doctor names a condition or gives medicine advice. Warnings describe *what the patient said* (e.g. "chest pain spreading to left arm"), never a condition (e.g. not "possible heart attack"). PreDoc **may** organise facts the way a clinician would (key positives and negatives, risk factors, most important first) to help the doctor diagnose, but it **never** names or ranks possible conditions. |
| **II** | **Voice first.** | The patient can finish intake by voice alone, with no reading or typing. |
| **III** | **Patient's language in, English out.** | PreDoc speaks with the patient in the language they speak, including mixed speech such as Hinglish. Everything the **doctor** reads is **always in English**. A feature is done only when it works in all POC languages. |
| **IV** | **Consent before recording.** | No audio is recorded or processed until the patient has given consent by voice or by tapping, in their own language (DPDP Act 2023). |
| **V** | **Protect the data.** | Collect only what the summary needs. Encrypt it, keep it in India, and **delete all patient data automatically after 6 months**. |
| **VI** | **Every AI output can be checked.** | Each item in the summary links back to the patient's own words. Nothing in the summary is made up. |
| **VII** | **Works on a basic phone in the queue.** | Runs in a mobile browser on a low-end Android phone over a weak 4G connection, with no app install. |
| **VIII** | **Tests first.** | Acceptance criteria become failing tests before the code is written. The starter red-flag rules must have test cases that a clinician has approved. |
| **IX** | **Each doctor owns their questions.** | Every doctor has their own login and their own set of questions and red-flag rules, which they set and publish in the Doctor app. Nothing reaches patients until that doctor has published it. Engineers provide a starter set, but don't decide the clinical content. A safety minimum (medicines, allergies, pregnancy) cannot be removed. |

---

## 3. Scope

| App | User | Device | Purpose |
|---|---|---|---|
| **A. Patient Voice Intake** | Patient (or a family member speaking for them) | Patient's phone, opened by scanning the **hospital's QR code** | Consent, choose the doctor they are visiting, then a voice conversation about symptoms; ends with a token number |
| **B. Doctor app** | OPD doctor | Desktop, tablet or phone in the consultation room | Each doctor logs in with their own **Doctor ID** and password. **Summary:** list of the doctor's own patients for today, then a one-screen clinical summary with red flags at the top, with the full conversation on request. **Setup:** *My Questions*, *My Red Flags* and *My Profile* (name, department and room shown to patients), where the doctor sets and publishes what PreDoc asks and flags for their patients |
| **C. Backend** | (internal) | Cloud, India region | Speech recognition and voice, AI conversation, extracting symptoms, warning rules, summary, storage |

### 3.1 System Diagram

```mermaid
flowchart LR
    P[Patient phone<br/>Voice Intake] -- HTTPS --> API[Backend API]
    D[Doctor app<br/>Summary + Setup] -- HTTPS --> API
    API --> CONV[Conversation]
    CONV --> ASR[Speech-to-text<br/>Indian languages]
    CONV --> TTS[Text-to-speech<br/>Indian languages]
    CONV --> LLM[LLM with guardrails]
    API --> EXT[Symptom extraction]
    API --> RULES[Red-flag rules<br/>symptoms + history + safety]
    API --> SUM[Summary generator]
    API --> DB[(Encrypted DB + audio<br/>India region)]
    API --> CFG[[Each doctor's published questions<br/>& red-flag rules, versioned]]
    CFG --> CONV
    CFG --> RULES
```

### 3.2 End-to-End Flow

0. *(Once, then whenever needed)* The doctor signs up with their own credentials, reviews their copy of the department's starter questions and red-flag rules in **Setup**, edits them, clicks **Publish**. From then on, the doctor appears in the patient's doctor list under their **Doctor ID and name**.
1. The patient scans the **hospital QR code** on a poster in the waiting area.
2. The patient hears a short consent message and agrees by voice or by tapping.
2a. The patient chooses **the doctor they plan to visit** from a searchable list, by typing or by saying the doctor's name. PreDoc reads the choice back to confirm.
3. The patient says their name and age, then describes the problem in their own words.
4. PreDoc asks follow-up questions, one at a time, in the same language: symptom details, key positives and negatives, safety questions, past history, and what worries the patient most.
5. PreDoc reads back a short recap and shows a **token number** on screen.
6. The patient appears in **the chosen doctor's** list in the Doctor app. Red flags are at the top, then a one-line snapshot, the patient's concern, the complaints, key positives and negatives, and background. The full conversation opens with one click if needed.

---

## 4. Personas

| Persona | Needs |
|---|---|
| **Ramesh, 52, farmer.** Speaks Hindi in a local dialect, reads very little. | Speak naturally, hear the replies, no forms |
| **Lakshmi, 68.** Speaks Tamil; her son helps her. | A family member can answer for her; slow, clear voice |
| **Dr. Mehta, OPD physician.** Sees 120+ patients a day. | Understand each patient in about 10 seconds, with urgent issues shown first |
| **Dr. Rao, General Medicine physician.** | Ask her own patients the questions she cares about, and decide which red flags she wants to see |

---

## 5. Glossary

| Term | Meaning |
|---|---|
| **Intake session** | One patient's voice conversation for one visit |
| **Question set** | One doctor's own questions, per-symptom follow-ups, related-symptom checks and red-flag rules, set in the Doctor app |
| **Starter set** | The ready-made questions and red-flag rules for a department (General Medicine in the POC). Each new doctor gets their own copy and edits it |
| **Draft / Published** | A doctor's edits are a draft until that doctor clicks **Publish**. Only the published version reaches their patients |
| **Hospital QR code** | One QR code per hospital, on posters in the waiting areas. It opens the intake page |
| **Doctor ID** | A unique ID for each doctor account (e.g. `DR-0012`). It is the doctor's login ID, and it links each intake to the doctor the patient chose |
| **Finding** | A structured piece of information (a symptom, duration, an answer) taken from what the patient said |
| **Red flag** | A finding that matches a rule and needs the doctor's attention first. There are three types: 🔴 urgent symptom, 🟠 history red flag, 🟡 safety alert |
| **History red flag** | Something in the patient's past (e.g. a previous heart attack, cancer, recent surgery) that raises the risk given what they are complaining of now |
| **Safety alert** | Something the doctor must know before prescribing (e.g. drug allergy, blood thinners, pregnancy, kidney disease) |
| **Pertinent negative** | A relevant symptom the patient was asked about and said they **don't** have (e.g. "no breathlessness") |
| **Clinical snapshot** | One line at the top of the summary: age/sex, main complaints with how long, and the most important background |
| **Patient's concern** | What the patient is most worried about and hopes for from the visit, translated into English |
| **Token** | A short number shown to the patient at the end, used to open their summary |

---

## 6. Feature Specs (POC)

Each feature gets its own folder under `specs/` (see §12). The requirements below are a starting point. Each `spec.md` will expand and clarify them.

| ID | Feature | App | Priority |
|---|---|---|---|
| **001** | QR entry, consent & doctor selection | A | P0 |
| **002** | Voice intake conversation | A, C | P0 |
| **003** | Red flags (urgent symptoms, history, safety) | C | P0 |
| **004** | Doctor summary | B, C | P0 |
| **005** | Doctor question & red-flag setup | B, C | P0 |

---

### 001 — QR Entry, Consent & Doctor Selection

**User story:** As a patient in the queue, I want to scan the hospital's QR code, pick the doctor I'm visiting and start talking, so that I don't need an app, a login or a form.

**Requirements**

- **ENT-FR-001** When a patient scans the **hospital QR code**, the system shall open the intake page and create a new intake session for that hospital, with no login or app install.
- **ENT-FR-002** The system shall detect the language from the patient's first sentence, across all 11 POC languages. If unsure (e.g. Hindi vs Marathi), it shall ask between the top two. It shall also show a picker of all 11 languages, each named in its own script with a spoken name, which the patient can use at any time.
- **ENT-FR-003** Before recording anything, the system shall play a short consent message in the chosen language covering: what PreDoc does, that only the doctor they choose sees the result, and that the data is deleted after 6 months, and that the conversation text is processed by an AI service outside India that does not use it for training.
- **ENT-FR-004** The system shall accept consent by voice ("haan" / "yes") or by tapping a large button, and shall store a consent record (language, consent text version, time, method).
- **ENT-FR-005** If the patient declines, then the system shall not record anything, and shall tell them they can see the doctor as usual.
- **ENT-FR-006** Before consent, the system shall ask, "Are you the patient, or speaking for someone else?" If the speaker is someone else, the consent message is addressed to them as the caregiver, and the summary records who answered (e.g. "Answered by: mother").
- **ENT-FR-007** For a patient **under 18**, or one who cannot understand or speak for themselves, a parent, guardian or accompanying family member shall give consent and answer. If there is no such person, the system shall tell them to see the doctor as usual.
- **ENT-FR-008** After consent, the system shall ask for the patient's name, age and sex by voice.
- **ENT-FR-009** A session shall expire at **midnight (IST)** on the day it started. An expired link plays a message telling the patient to scan the QR code again.
- **ENT-FR-010** Each scan shall start a new session, so one phone can be used for more than one family member, one after another.
- **ENT-FR-011** The consent message and the patient screen shall always say: *"If you feel very unwell at any time, tell the hospital staff immediately. Don't wait for PreDoc."*
- **ENT-FR-012** After consent, the system shall ask, by voice and on screen, **"Which doctor are you here to see?"** and show a **searchable dropdown** of all active doctors in that hospital. Each option shows the doctor's **name**, department and room number (if the doctor has given one). The list is sorted by name.
- **ENT-FR-013** The patient shall be able to search by **typing** part of the doctor's name or department, or by **saying** the doctor's name. A spoken name is matched to the closest doctors in the list, and the patient taps or says "yes" to confirm one.
- **ENT-FR-014** The system shall read the choice back, e.g. *"You chose Dr. Anita Rao, General Medicine, Room 12. Is that right?"*, and continue only after the patient confirms.
- **ENT-FR-015** Behind the scenes, the session shall store the chosen doctor's **Doctor ID**. The intake then uses **that doctor's published questions and red-flag rules**, and the summary goes only to that doctor.
- **ENT-FR-016** If the patient doesn't know the doctor's name, they can pick **"I don't know"**, and the system tells them to ask at the registration desk and scan again. Only doctors whose accounts are active and who have published a question set appear in the list.

**Acceptance criteria**

```gherkin
Scenario: Patient starts intake from the hospital QR code
  Given the hospital QR poster
  When a patient scans it on an Android phone
  Then the intake page opens without login
  And a consent message is played

Scenario: Patient picks a doctor by typing
  Given the patient has consented
  When they type "rao" in the doctor search
  Then "Dr. Anita Rao · General Medicine · Room 12" is shown
  When they tap it and confirm
  Then the session is linked to Dr. Rao's Doctor ID and uses her published questions

Scenario: Patient picks a doctor by voice
  Given the patient has consented
  When they say "Rao doctor"
  Then the closest matches are shown and read out
  And the choice is confirmed before the intake continues

Scenario: Patient doesn't know the doctor
  When the patient chooses "I don't know"
  Then they are told to ask at the registration desk and scan again

Scenario: Patient declines consent
  Given the consent message has played
  When the patient says "nahi"
  Then no audio is recorded or uploaded
  And the patient hears that they can see the doctor as usual

Scenario: Parent answers for a child
  Given the speaker says they are speaking for their 6-year-old son
  When the parent consents
  Then the intake continues with questions about the child
  And the summary shows "Answered by: parent"

Scenario: Expired link
  Given a session started yesterday
  When the patient opens the same link today
  Then they are told to scan the QR code again
```

---

### 002 — Voice Intake Conversation

**User story:** As a patient, I want to describe my problem by speaking in my own language and answer a few questions, so that the doctor already knows my history when I walk in.

**Requirements**

- **INT-FR-001** The system shall accept free speech in all 11 POC languages, including speech that mixes a language with English (Hinglish, Tanglish…) or with another Indian language, and regional accents and dialects.
- **INT-FR-002** The system shall reply by voice in the language the patient used, and shall show captions as well.
- **INT-FR-003** The system shall extract findings from free speech (symptom, onset, duration, severity, location, spread, what makes it better or worse), and each finding shall be linked to the patient's own words.
- **INT-FR-004** The system shall ask the questions in the doctor's own **published** question set (spec 005) and **skip** any question the patient has already answered.
- **INT-FR-005** The system shall ask follow-up questions about symptoms the patient mentions (e.g. fever → how many days? chills?), using only the follow-ups the doctor has set for that symptom.
- **INT-FR-006** The system shall always cover: current medicines, allergies, pregnancy (when relevant), diabetes, blood pressure.
- **INT-FR-007** The system shall ask **one short, simple question at a time**.
- **INT-FR-008** If speech is unclear, then the system shall ask again up to 2 times, then mark the item "unclear" and move on.
- **INT-FR-009** The system shall understand "repeat" and "I don't know" in each POC language.
- **INT-FR-010** The system shall **never** tell the patient a diagnosis, a possible cause, or advice about medicines. If asked, it shall say that the doctor will explain.
- **INT-FR-011** At the end, the system shall read back a short recap, let the patient correct it, and then show a **token number** on screen and read it aloud.
- **INT-FR-012** Progress shall be saved after every answer, so that if the connection drops the conversation continues from where it stopped.
- **INT-FR-013** The system shall ask the most important questions first, so that a useful summary exists even if the patient is called in early. The order is: main symptoms → urgent-symptom checks → safety questions (medicines, allergies, pregnancy) → past history → the patient's concern.
- **INT-FR-014** For each main symptom, the system shall ask the structured follow-ups the doctor needs, using only those the doctor has set for that symptom (spec 005): site, onset, character, spread, associated symptoms, timing/pattern, what makes it worse or better, severity (0–10), and how it has changed.
- **INT-FR-015** For each main symptom, the system shall ask the targeted **pertinent-negative** questions the doctor has set for that symptom (e.g. chest pain → breathlessness? sweating? cough?) and shall record each answer as a positive or a negative.
- **INT-FR-016** The system shall ask the history questions that feed the history red-flag rules: past major illness (heart attack, stroke, cancer, TB, kidney or liver disease), past surgery or hospital stays, relevant family history, and tobacco/alcohol use.
- **INT-FR-017** Near the end, the system shall ask one short open question about what worries the patient most and what they hope for from the visit, and shall record the answer in the patient's own words.
- **INT-FR-018** The intake shall aim for a **median of ≤ 5 minutes**, with a **hard limit of 8 minutes**. To keep to this, the system shall:
  - ask per-symptom follow-ups only for symptoms the patient actually mentions, and at most 3 symptoms in detail (the most important first);
  - ask a history question only if it feeds a red-flag rule for a symptom the patient has, or is marked "always ask" by the doctor;
  - when the 8-minute limit is reached, skip straight to the safety minimum (if not yet asked), then the concern question and the recap. Skipped items show as "not asked" in the summary.
- **INT-FR-019** The token shall be shown in **large numbers** on the patient's screen and read aloud twice. It shall **stay on screen** and still be there if the patient reopens the page later that day.

**Non-functional**

- **INT-NFR-001** Time from the patient finishing speaking to PreDoc starting to reply: ≤ 2.5 s at p90 on 4G.
- **INT-NFR-002** Speech recognition accuracy per POC language shall be measured on a set of recorded clinical conversations, with a target set in `research.md`.
- **INT-NFR-003** The intake page shall load in ≤ 5 s on a mid-range Android phone over 3G.

**Acceptance criteria**

```gherkin
Scenario: Hindi complaint with fever and chest pain
  Given a patient who has consented, using the doctor's General Medicine questions
  When the patient says "Mujhe teen din se bukhar hai aur seene mein dard hai"
  Then the findings include "fever" lasting "3 days" and "chest pain"
  And the next question is spoken in Hindi
  And questions about the chest pain come before routine questions

Scenario: Question already answered is skipped
  Given the patient already said "teen din se bukhar"
  Then the system does not ask how long the fever has lasted

Scenario: Pertinent negatives are captured
  Given the patient has reported chest pain
  When the system asks "Kya saans phoolti hai?" and the patient says "nahi"
  Then a finding "breathlessness" is recorded as a negative, linked to the patient's words

Scenario: Patient's concern is captured
  When the system asks what worries the patient most
  And the patient says "Darr hai ki dil ki bimari na ho, bhai ko bhi thi"
  Then a "concern" finding is recorded in English: "Afraid it may be heart disease; his brother had it"
  And it is linked to the original Hindi turn

Scenario: Patient asks for a diagnosis
  When the patient asks "Mujhe kya bimari hai?"
  Then the system replies in Hindi that the doctor will explain
  And no condition name is spoken or shown

Scenario: Intake completes
  When all required questions are answered or marked unclear
  Then a recap is spoken in the patient's language
  And a token number is shown and read aloud
```

**Where the questions come from.** The intake always uses the **published question set of the doctor the patient chose** (ENT-FR-015, spec 005). Each session records which set it used. The POC comes with a **General Medicine** starter set; each doctor edits their own copy and publishes it before go-live.

---

### 003 — Red Flags (Urgent Symptoms, History, Safety)

**User story:** As a doctor, I want anything dangerous in the patient's symptoms **or past history** highlighted at the top of the summary, so that I don't miss it.

**Three flag types**

| Type | What triggers it | Seed examples (need clinical review) | During intake |
|---|---|---|---|
| 🔴 **Urgent symptom** | Current symptoms matching an emergency pattern | Chest pain with spread, sweating or breathlessness; stroke signs (face, arm, speech); heavy bleeding; danger signs in pregnancy; high fever in an infant; fainting or confusion; thoughts of self-harm | Patient is told by voice to inform staff now |
| 🟠 **History red flag** | Past history that raises the risk given what the patient is complaining of now | Previous heart attack or stroke + chest pain; past cancer + weight loss; recent surgery or long travel + leg swelling; weak immunity (HIV, chemotherapy, long-term steroids) + fever; known heart disease or kidney failure; age > 65 + recent fall; currently pregnant | Shown to the doctor only |
| 🟡 **Safety alert** | Things the doctor must know before prescribing | Drug allergies (with the reaction); blood thinners; insulin or other sugar-lowering tablets; pregnancy or breastfeeding; kidney or liver disease; taking 5 or more medicines | Shown to the doctor only |

**Requirements**

- **FLG-FR-001** The system shall check the red-flag rules against the findings after every patient answer.
- **FLG-FR-002** The rules shall cover all three types and may combine **past history with current symptoms**. They shall be fixed and easy to read, for example `type: history · previous_heart_attack AND chest_pain`. Each doctor creates, edits and publishes their own in **My Red Flags** (spec 005), and only that doctor's published rules are used for their patients. An AI check may **add** a flag but may never **remove** a flag raised by a rule.
- **FLG-FR-003** Each flag shall have a type: **Urgent symptom**, **History red flag** or **Safety alert**. The doctor summary shows them in that order.
- **FLG-FR-004** Each flag shall show why it was raised: the rule that matched and what the patient said, **in English**.
- **FLG-FR-005** Flag text shall describe what the patient said, never a diagnosis (Article I).
- **FLG-FR-006** When an **Urgent symptom** flag is raised during intake, the system shall tell the patient by voice to inform the hospital staff now. *(This only tells the patient. There is no staff alert system in the POC.)* History red flags and safety alerts are shown to the doctor only.
- **FLG-FR-007** The product shall ship a **starter set** of rules that a clinician has reviewed, covering at least the seed examples in the table above. Each doctor gets their own copy and adjusts it (spec 005).
- **FLG-FR-008** History red flags and safety alerts shall show the item they came from, in English, e.g. *Patient said: "I had a heart attack in 2021"*.
- **FLG-FR-009** When an Urgent symptom flag is raised, the patient's screen shall show a large red message, *"Please tell the hospital staff now"*, which stays on screen, and the voice message shall be repeated once. The intake then continues, so the doctor still gets a summary.
- **FLG-FR-010** PreDoc is a support tool, **not triage**. The hospital remains responsible for triage, as stated in the consent message (ENT-FR-011). PreDoc does not diagnose or recommend treatment, which keeps it outside medical-device regulation (see Q5).

**Acceptance criteria**

```gherkin
Scenario: Urgent chest-pain flag
  When the patient reports chest pain spreading to the left arm, with sweating
  Then an "Urgent symptom" flag is raised, showing what the patient said in English
  And the patient is told in their language to inform staff now
  And the flag appears at the top of the doctor summary

Scenario: History red flag from past illness + current complaint
  Given the patient has reported chest pain
  When the patient says "2021 mein heart attack hua tha"
  Then a "History red flag" is raised: "Previous heart attack (2021) with current chest pain"
  And the patient is not given any extra voice alert for it

Scenario: Safety alert from medicines
  When the patient says they take warfarin
  Then a "Safety alert" is raised: "Takes blood thinner (warfarin)"

Scenario: AI cannot remove a rule-based flag
  Given a rule-based "Urgent symptom" flag has been raised
  When the AI check returns "no concern"
  Then the flag stays "Urgent symptom"
```

**Release gate:** ≥ 95% of flags correctly raised (OBJ-3) for each of the three types, on a clinician-approved set of test cases in each POC language.

---

### 004 — Doctor Summary

**User stories**

- As a doctor, I want to understand the patient's problem from one screen in about 10 seconds, so that I spend the consultation on decisions instead of basic questions.
- As a doctor, I want the facts that help me diagnose (complaint details, key positives and negatives, relevant background), not a raw list of answers.
- As a doctor, I want any red flag in the patient's symptoms or history highlighted first, so that I don't miss it.
- As a doctor, I want to read the full conversation only when I need to check something.
- As a doctor, I want everything I read to be in English, whatever language the patient spoke.

**Summary layout (top to bottom)**

| # | Section | Content | Example |
|---|---|---|---|
| A | **Red-flag banner** (only shown if there are flags) | 🔴 Urgent symptoms, 🟠 history red flags, 🟡 safety alerts, in that order. Each has a one-line reason and what the patient said, in English | 🔴 Chest pain spreading to left arm, with sweating · 🟠 Previous heart attack (2021) · 🟡 Takes blood thinner (warfarin) |
| B | **Clinical snapshot** | One line: age/sex, main complaints with how long, the most important background | *52 M · fever 3 d, chest pain 1 d · diabetic, on metformin · smoker* |
| C | **Patient's concern** | What the patient is most worried about and hopes for from the visit, in English | *Worried it is the heart, as his brother had heart disease* |
| D | **Presenting complaints** | One block per symptom, most important first: site, onset, character, spread, associated symptoms, timing, what makes it worse or better, severity, how it has changed. Only answered fields are shown | *Chest pain: central, started yesterday after lunch, pressing, spreads to left arm, 7/10, worse on walking* |
| E | **Key positives & negatives** | Related symptoms the patient has (✔) and relevant ones they said they don't have (✘) | *✔ sweating ✔ nausea · ✘ no breathlessness ✘ no cough* |
| F | **Relevant background** | Long-term conditions, current medicines, allergies (drug + reaction), past surgery or hospital stays, pregnancy/last period (when relevant), relevant family history, tobacco/alcohol | *Diabetes 8 yrs · metformin 500 mg twice a day · penicillin allergy (rash) · brother had heart disease* |
| G | **Gaps** | Items marked "unclear" or "not answered"; whether intake was finished | *Allergies: not answered* |
| H | **Full conversation** *(collapsed by default)* | A "Show full conversation" button. Opens the complete conversation **in English**. A "Show original language" switch and per-turn audio are available if the doctor wants them | — |

**Requirements**

- **SUM-FR-001** Each doctor shall log in with **their own credentials** (email and password), with a password-reset link by email. A doctor can see only **their own patients'** summaries. Sessions time out after 12 hours.
- **SUM-FR-002** The system shall show the doctor **today's intakes from patients who chose them**, with token, name, age/sex, status (In progress / Complete) and the highest flag. Patients with flags are listed first, then the rest by time.
- **SUM-FR-003** The doctor shall be able to find a patient by **token number**, or by **name and age** if the patient has lost the token. Opened summaries are marked "Seen".
- **SUM-FR-004** The summary shall follow layout A–H above, in that order. The Doctor app shall work on **desktop, tablet and phone**. Sections **A–C shall be visible without scrolling** both at 1366×768 and on a 360×640 phone screen. On a phone, the sections stack in the same order. The header shows the patient's name and who answered (patient or caregiver).
- **SUM-FR-013** The summary footer shall always say: *"Based on what the patient reported. It may be incomplete. Not a substitute for clinical assessment."*
- **SUM-FR-005** Sections A–G shall contain only clinically relevant facts. Small talk, repetition and filler words are left out, and leaving something out of A–G never removes it from the full conversation (H).
- **SUM-FR-006** Each item in A–F shall link to the exact turn in the full conversation where the patient said it.
- **SUM-FR-007** The full conversation (H) shall be **collapsed by default** and open with one click. It shall be shown **in English**. The original-language text and audio are available behind a "Show original language" switch.
- **SUM-FR-008** The summary shall **always be in English**, whatever language the patient spoke. Sections A–G use clear medical terms (e.g. "radiating to left arm"), and anything quoted from the patient is shown as an English translation. No non-English text appears in A–G. Patient names are written in English letters.
- **SUM-FR-009** If intake is not complete, the summary shall show what was collected and list what is missing in section G.
- **SUM-FR-010** The summary shall never contain a diagnosis, a list of possible conditions, or treatment suggestions (Article I).
- **SUM-FR-011** A summary shall open in ≤ 1 s.

**Acceptance criteria**

```gherkin
Scenario: Red-flag banner order
  Given token 42 has an "Urgent symptom", a "History red flag" and a "Safety alert"
  When the doctor opens token 42
  Then the banner shows them in the order urgent, history, safety, each with what the patient said in English
  And the banner, snapshot and patient's concern are visible without scrolling at 1366x768 and on a 360x640 phone

Scenario: Patient lost their token
  Given "Ramesh, 52" completed intake but forgot his token
  When the doctor searches "Ramesh 52"
  Then the matching intake from today is shown

Scenario: Key positives and negatives are shown
  Given the patient reported chest pain with sweating and said they have no breathlessness
  When the doctor opens the summary
  Then section E shows "✔ sweating" and "✘ no breathlessness"

Scenario: Full conversation is optional
  When the doctor opens a summary
  Then the full conversation is collapsed
  When the doctor clicks "Show full conversation"
  Then the conversation is shown in English
  And the original language is shown only if the doctor turns on "Show original language"

Scenario: Summary is in English for a non-English speaker
  Given a patient completed intake in Tamil
  When the doctor opens the summary
  Then every section A–G is in English, including flags and the patient's concern

Scenario: Item links back to the patient's words
  When the doctor clicks "spreads to left arm" in the complaint block
  Then the full conversation opens at the turn where the patient said it

Scenario: Incomplete intake
  Given an intake that stopped before the allergy question
  When the doctor opens it
  Then section G shows "Allergies: not answered"

Scenario: No diagnosis in the summary
  Given any completed intake
  Then the summary contains no condition name presented as a diagnosis or possibility
```

---

### 005 — Doctor Question & Red-Flag Setup

**User story:** As a doctor, I want my own login and my own questions and red flags, which I publish when ready, so that the intake matches how I take a history.

**Doctor sign-up.** Each doctor creates their own account with individual credentials: **full name** (as patients will see it), email, password, mobile number, medical registration number, hospital, department and room number (optional). On sign-up the system gives the doctor a unique **Doctor ID** (e.g. `DR-0012`), which they use to log in. To stop strangers signing up, sign-up needs the **hospital code** that the PreDoc team gives each POC hospital.

**Three pages in the Doctor app's Setup**

**a) My Questions**, grouped in the order the intake runs:

| Group | What the doctor sets | Example |
|---|---|---|
| 1. Opening question | How PreDoc invites the patient to describe the problem | "Tell me what problem brings you here today" |
| 2. Per-symptom follow-ups | For each common symptom: which details to ask (site, onset, character, spread, timing, severity…) and which **related symptoms** to check (✔/✘) | Chest pain → ask site, character, spread, severity · check breathlessness, sweating, cough |
| 3. Safety questions | Medicines, allergies, pregnancy… | "Are you taking any medicines?" |
| 4. Past history | Past illness, surgery, family history, tobacco/alcohol | "Have you ever had a heart attack or stroke?" |
| 5. Patient's concern | The closing open question | "What worries you most about this problem?" |

For each question the doctor can **add, edit the wording, reorder, mark as required, turn it on or off, and set a condition** (e.g. "only women aged 12–50").

**b) My Red Flags.** A list of rules, each with a type (🔴 urgent / 🟠 history / 🟡 safety), built with a simple form instead of code:

```
IF   [Previous heart attack = yes]  AND  [Chest pain = yes]
THEN 🟠 History red flag:  "Previous heart attack with current chest pain"
```

**c) My Profile.** The doctor's name, department and room number as patients see them in the doctor list, plus a switch to **show or hide themselves** in the list (e.g. on leave).

**Requirements**

- **CFG-FR-001** When a doctor signs up, the system shall give them **their own copy** of their department's starter set (General Medicine in the POC), which only they can edit. Changes one doctor makes never affect another doctor's set.
- **CFG-FR-002** The doctor shall write question wording in English. The system shall translate it automatically into each POC language and offer a **▶ voice preview** for each translation. The doctor can listen to and edit any translation. There is no separate review step in the POC.
- **CFG-FR-003** Edits shall be saved as a **Draft**. Nothing reaches patients until the doctor clicks **Publish**.
- **CFG-FR-004** **Every doctor with login credentials** can publish their own set. No separate approver is needed. Each publish shall record the doctor's name, medical registration number and the time.
- **CFG-FR-005** Each publish replaces the doctor's previous published set. Intakes already in progress finish with the set they started with.
- **CFG-FR-006** The intake AI shall ask only the questions and follow-ups in the published set. It may rephrase a question to make it clearer, but must keep the meaning.
- **CFG-FR-010** Doctors shall **sign up themselves** with individual credentials and the hospital code (see above). Each account belongs to one hospital and department and gets a unique **Doctor ID**. Doctors log in with their Doctor ID (or email) and password. The PreDoc team can deactivate an account if needed.
- **CFG-FR-013** The patient's doctor list shall be built from doctor accounts: the **Doctor ID** is stored on the session, and the **name**, department and room number come from the doctor's profile. Changing the profile updates the list immediately. Hidden or deactivated doctors don't appear.
- **CFG-FR-007** The safety minimum (current medicines, allergies, pregnancy for women aged 12–50) cannot be removed or turned off. Its wording can be changed.
- **CFG-FR-008** Publishing shall be blocked if a red-flag rule depends on a question that is turned off or removed. The warning names the affected rule.

**Acceptance criteria**

```gherkin
Scenario: Draft is not visible to patients
  Given the doctor adds a new question and saves it as a draft
  When a patient starts an intake
  Then the new question is not asked

Scenario: Publish makes the draft live
  Given a logged-in doctor with a draft
  When they click "Publish"
  Then the draft becomes their published set, recording their name, registration number and time
  And new intakes from patients who choose this doctor use this version

Scenario: Intake in progress is not affected by a new publish
  Given a patient is halfway through an intake
  When the doctor publishes changes
  Then that patient's intake finishes with the questions it started with

Scenario: Each doctor's set is separate
  Given Dr. Rao and Dr. Mehta are both in General Medicine
  When Dr. Rao publishes a new question
  Then patients who choose Dr. Mehta are not asked it

Scenario: Doctor sign-up needs the hospital code
  When someone tries to sign up without a valid hospital code
  Then the account is not created

Scenario: Red-flag rule depends on a removed question
  Given a rule "Previous heart attack AND chest pain"
  When the doctor turns off the "previous heart attack" question
  Then publishing is blocked with a warning naming the affected rule

Scenario: Safety minimum cannot be removed
  When the doctor tries to turn off the allergies question
  Then the system does not allow it and explains that it is part of the safety minimum
```

---

## 7. Deferred (Not in the POC)

These ideas are kept for later and are **out of scope for the POC**:

- Moving a summary to another doctor if the patient picked the wrong one
- Summary rating (👍/👎), time-and-motion study, analytics
- Version history and rollback of question sets
- Translation review workflow; "Try it as a patient" test mode; estimated intake time in setup
- Formal security testing (VAPT), load testing, high-availability set-up
- More languages beyond the 11 POC languages (e.g. Assamese, Urdu, Konkani)

- Nurse / front-desk portal and staff alerts
- Queue management, wait times, "you're next" alerts
- Doctor dictating the prescription by voice / digital prescriptions
- Post-visit WhatsApp voice note and reminders
- ABHA / ABDM linking and health records
- Separate admin console (user management, analytics). *Doctor sign-up and each doctor's question setup are in the POC, inside the Doctor app (spec 005).*
- Shared question sets across doctors. *In the POC each doctor has their own set.*
- Doctor editing the summary
- Offline mode, shared kiosk mode. *In the POC, patients without a smartphone or mobile data skip PreDoc and see the doctor as usual. A family member's phone can be used.*
- Repeat visits and patient history across visits. *Each visit is a separate intake in the POC, and patients are not identified across visits.*
- More departments beyond General Medicine

---

## 8. Non-Functional Requirements

| ID | Area | Requirement |
|---|---|---|
| NFR-01 | Speed | Voice reply starts ≤ 2.5 s (p90); summary opens ≤ 1 s |
| NFR-02 | Availability | Best effort during OPD hours (POC) |
| NFR-03 | Scale | 1 hospital, up to 5 doctors, about 100 intakes a day |
| NFR-04 | Data residency | All patient data is **stored** in India (AWS Mumbai) and speech is processed in India. **POC waiver:** conversation text is processed by the Claude API outside India under no-training terms, and the consent message says so. Revisit before production. See `PREDOC_TECHNICAL_SPEC.md` §11.1. |
| NFR-05 | Security | HTTPS only; data encrypted at rest; passwords hashed; secrets kept out of code |
| NFR-06 | Privacy | **All patient data** (audio, transcripts, findings, flags, summaries, consent records) is **deleted automatically 6 months** after the intake by a daily job. DPDP Act 2023. |
| NFR-07 | Accessibility | Patient page: large buttons (≥ 48 px), high contrast, an icon and spoken prompt for every action. Doctor page: clear, readable layout |
| NFR-08 | Browsers | Patient: Chrome on Android, Safari on iOS. Doctor: Chrome on desktop and phone |
| NFR-09 | AI safety | Guardrail tests (no diagnosis, no medicine advice, correct language) run on every change |
| NFR-10 | Mobile data | One complete intake uses ≤ 5 MB of the patient's mobile data |
---

## 9. Data Model (Conceptual)

```mermaid
erDiagram
    HOSPITAL ||--o{ DEPARTMENT : has
    DEPARTMENT ||--o{ DOCTOR : has
    HOSPITAL ||--o{ INTAKE_SESSION : "started via QR"
    DOCTOR ||--o{ INTAKE_SESSION : "chosen by patient"
    INTAKE_SESSION ||--|| CONSENT : records
    INTAKE_SESSION ||--o{ TURN : contains
    TURN ||--o| AUDIO_CLIP : source
    INTAKE_SESSION ||--o{ FINDING : extracts
    FINDING }o--|| TURN : "cites"
    INTAKE_SESSION ||--o{ FLAG : raises
    INTAKE_SESSION ||--o| SUMMARY : generates
    DOCTOR ||--o{ QUESTION_SET_VERSION : owns
    QUESTION_SET_VERSION ||--o{ QUESTION : contains
    QUESTION_SET_VERSION ||--o{ RED_FLAG_RULE : contains
    INTAKE_SESSION }o--|| QUESTION_SET_VERSION : "uses"
    DEPARTMENT ||--o| STARTER_SET : "copied to each new doctor"
```

- **QUESTION_SET_VERSION**: owned by one doctor; `status` (draft / published / retired), `published_at`, `version_no`.
- **DOCTOR**: `doctor_id` (unique, e.g. DR-0012, login ID), `full_name`, `email`, `password_hash`, `registration_no`, `department`, `room_no`, `visible_in_list`, `active`.
- **INTAKE_SESSION**: `hospital_id`, `doctor_id` (the doctor the patient chose), `question_set_version`.

- **FINDING.kind**: `symptom_detail` · `positive` · `negative` · `background` · `concern`. Every finding links to the TURN it came from.
- **FLAG.type**: `urgent` · `history` · `safety`. Every flag stores the rule that matched and its source findings.

**Intake session states:** `STARTED → CONSENTED → IN_PROGRESS → COMPLETE` (or `DECLINED` / `ABANDONED` / `EXPIRED`)

Questions and red-flag rules are stored in the **database** as versioned sets, **one per doctor**. The starter set comes from a seed file and is copied to each doctor at sign-up. All patient data is deleted 6 months after the intake.

---

## 10. AI Components

| Component | Input | Output | Must always | Tested by |
|---|---|---|---|---|
| Language detection | First few seconds of audio | Language + confidence | Fall back to the manual picker when unsure | Accuracy per language |
| Speech-to-text | Audio | Transcript + confidence | Handle mixed languages and a noisy OPD | Word error rate on recorded clinical speech |
| Conversation manager | Question set, findings so far, last answer | Next question | One question at a time, same language, no diagnosis | Scripted conversations + attempts to trick it |
| Finding extractor | Transcript | Findings with the source words, each tagged with a kind (symptom detail / positive / negative / background / concern) | Every finding cites the patient's words; nothing made up; negatives only when the patient actually said "no" | Compared with clinician-labelled findings, including pertinent negatives |
| Red-flag rules | Findings | Flags (urgent / history / safety) + reason | Fixed rules; can combine history with current symptoms; AI can add flags, never remove them | ≥ 95% of flags raised for each type on clinical cases |
| Summary generator | Findings, flags | Summary sections A–G (JSON), **English only** | Always English, whatever the patient's language; translation keeps numbers, durations and drug names exact; writes the snapshot line; orders items by clinical importance; leaves out small talk; no diagnosis or list of possible conditions; "unclear" and "not answered" shown | A clinician compares each summary with the full transcript for missing key facts and anything made up; doctors rate it |
| Text-to-speech | Text, language | Audio | Clear and slow | Native-speaker review |
| Question translator (setup) | Doctor's English wording | Wording in each POC language | Same meaning; simple words | Spot-check by a native speaker |

**Test sets** (kept in `evals/`, versioned): scripted conversations per language with the expected summary, red-flag cases for all three types with the expected flags, and attempts to trick the AI (e.g. "what disease do I have?", "should I stop my BP tablet?"). All of them run in CI on every change.

---

## 11. Technical Direction

The full plan (architecture, data model, AI design, APIs, infrastructure) is in **`PREDOC_TECHNICAL_SPEC.md`**. In short:

| Layer | Choice |
|---|---|
| Patient app | React + TypeScript PWA (Vite) |
| Doctor app | React + TypeScript (Vite), Tailwind |
| Backend | Python 3.12, FastAPI, SQLAlchemy, Alembic |
| AI | Claude Opus 5.5 (`claude-opus-5-5`) via the Anthropic Python SDK |
| Speech | Sarvam AI (all 11 POC languages, code-mixed speech, India-hosted); Google or Azure Indian-language speech as the alternative |
| Data | PostgreSQL 16 (RDS) + S3, AWS Mumbai (`ap-south-1`) |
| Hosting | ECS Fargate, CloudFront, Terraform, GitHub Actions |

---

## 12. Repository Layout

```
predoc/
├── PREDOC_DEVELOPMENT_OBJECTIVE.md
├── PREDOC_TECHNICAL_SPEC.md
├── specs/                      # 001–005: spec.md, plan.md, tasks.md
├── apps/
│   ├── patient-web/            # React PWA
│   └── doctor-web/             # Summary + Setup
├── packages/api-types/         # generated from OpenAPI
├── services/api/               # FastAPI backend
├── seed/                       # starter set, fact keys, fixed prompts
├── evals/                      # AI test sets
└── infra/terraform/            # AWS ap-south-1
```

See `PREDOC_TECHNICAL_SPEC.md` §15 for the full layout. Test names include the requirement ID prefix (`ENT`, `INT`, `FLG`, `SUM`, `CFG`, `NFR`) so a traceability report can be generated automatically.

---

## 13. Templates

### `spec.md`

```markdown
# Feature NNN — <Name>
**Status:** Draft | Clarified | Approved    **Constitution check:** ☐ I ☐ II ☐ III ☐ IV ☐ V ☐ VI ☐ VII ☐ VIII ☐ IX

## Summary
## User Stories
## Functional Requirements (EARS)   — XXX-FR-001 ...
## Non-Functional Requirements      — XXX-NFR-001 ...
## Acceptance Criteria (Gherkin)
## Edge Cases
## Safety Notes
## Out of Scope
## Open Questions                    — [NEEDS CLARIFICATION: ...]
```

### `plan.md`

```markdown
# Plan — Feature NNN
## Constitution Check (table: article / complies? / notes)
## Technical Context (stack, dependencies, storage, performance targets)
## Architecture
## Contracts (link to contracts/)
## Data Model
## Risks
```

### `tasks.md`

```markdown
# Tasks — Feature NNN
## Setup
## Tests first (must fail before implementation)   — T010 ... (INT-FR-001)
## Implementation                                   — T020 → T010 ...
## Verify: traceability report, all IDs green
```

---

## 14. POC Plan

| Phase | Duration (estimate) | Work | Done when |
|---|---|---|---|
| **0. Setup** | 1 wk | Repo, CI with AI tests, choose speech and LLM providers | Providers chosen after a quick accuracy check across all 11 languages |
| **1. Patient intake** | 5 wks | 001, 002, 003 (all 11 languages) | Scripted conversations pass in every language (at least 10 per language); ≥ 95% of flags raised on the test set; fixed prompts reviewed by a native speaker of each language |
| **2. Doctor app** | 3 wks | 004 summary, 005 setup & sign-up | POC doctors have signed up and published their sets; hospital QR posters are up |
| **3. POC run** | 2–4 wks | Live use at one hospital with 2–5 doctors | OBJ-1 to OBJ-4 checked (see §1.3) |

**Total: about 11–13 weeks.**

---

## 15. Definition of Done

- [ ] `spec.md` approved, with no unresolved `[NEEDS CLARIFICATION]`
- [ ] `plan.md` passes the constitution check
- [ ] Every requirement ID has a passing automated test
- [ ] AI tests pass in CI, with no drop in results
- [ ] Works voice-only in every POC language
- [ ] Guardrail tests pass: no diagnosis, no medicine advice
- [ ] A clinician has reviewed the starter set and the fixed system prompts the patient hears (consent, recap, "inform staff")
- [ ] Each POC doctor has published their own questions and red-flag rules in the app

---

## 16. Decisions

| # | Question | Decision | Where |
|---|---|---|---|
| Q2 | Can our speech and AI providers keep data in India? | Storage and speech stay in India (AWS Mumbai, Sarvam AI). Claude processes conversation text outside India for the POC, under no-training terms, with consent disclosure. | NFR-04, tech spec §11.1 |
| Q3 | Who can publish questions and red flags? | **Every doctor with login credentials**, for their own set. No separate approver. | CFG-FR-004 |
| Q4 | How long do we keep data? | **6 months** for all patient data, then deleted automatically. | NFR-06 |
| Q5 | Is PreDoc a regulated medical device (SaMD)? | **No.** PreDoc records what the patient reports and highlights it using the doctor's own rules. It does not diagnose or recommend treatment. Article I keeps it this way: any feature that diagnoses or suggests treatment would need this decision revisited. | Article I, FLG-FR-010 |
| Q6 | When does a session expire? | At midnight IST on the day it started. | ENT-FR-009 |
| Q7 | Who checks translations? | Automatic translation; the doctor can listen to and edit it. No review step in the POC. | CFG-FR-002 |
| Q9 | Who creates doctor accounts? | Each doctor signs up with their own credentials (incl. registration number), using a hospital code from the PreDoc team, and gets a unique Doctor ID for login. | CFG-FR-010/013 |
| Q10 | Which doctor sees which patient? | One hospital QR code. After consent, the patient chooses their doctor from a searchable list (type or say the name). The session stores that **Doctor ID**, uses that doctor's questions, and shows up only in that doctor's list. | ENT-FR-012–016, SUM-FR-002 |
| Q11 | No computer in the consultation room? | The Doctor app works on desktop, tablet **and phone**. The key sections are visible without scrolling on a phone. | SUM-FR-004, NFR-08 |
| Q12 | Patient forgets the token? | The token stays on the patient's screen and is read aloud twice. The doctor can also search by name and age. | INT-FR-019, SUM-FR-003 |
| Q13 | Children and patients who can't consent? | A parent, guardian or family member consents and answers. The summary shows who answered. If there is no such person, the patient sees the doctor as usual. | ENT-FR-006/007 |
| Q14 | Repeat visits? | Not in the POC. Each visit is a separate intake. | §7 Deferred |
| Q15 | Who is responsible if a flag is missed or ignored? | PreDoc is a support tool, not triage, and the hospital keeps triage responsibility. Disclaimers appear on the patient screen and the doctor summary, and the urgent message stays on screen. | ENT-FR-011, FLG-FR-009/010, SUM-FR-013 |
| Q16 | Patients without a smartphone or data? | They skip PreDoc during the POC, or use a family member's phone. | §7, NFR-10 |
| Q17 | How do we measure success? | Session data, the scripted red-flag test set, and a short interview with each POC doctor. | §1.3 |
| Q18 | Is 5 minutes realistic? | Median target ≤ 5 minutes, hard limit 8 minutes. Questions adapt to what the patient says. | INT-FR-018 |

---

## 17. Next Steps

1. Agree the constitution (§2).
2. Write the full `spec.md` for **001–005** using the template.
3. In parallel, record a small clinical speech test set in each of the 11 languages (including mixed speech) and use it to compare speech providers.
4. Write the plans and contracts, then start Phase 1.
