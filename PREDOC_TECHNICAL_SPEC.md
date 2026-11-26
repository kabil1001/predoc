# PreDoc POC — Technical Spec (Plan Gate)

> **Companion to:** `PREDOC_DEVELOPMENT_OBJECTIVE.md` (the *what* and *why*). This document is the *how*.
> **SDD gate:** Plan. Covers the tech stack, architecture, data model, AI design, APIs, components, infrastructure and testing for the POC.
> **Status:** Draft v0.1 · 2026-11-17
> **Decisions behind this plan:** Python + FastAPI backend · React + TypeScript frontends · AWS Mumbai (`ap-south-1`) · Claude Opus 5.5 for AI · 11 patient languages (English + 10 major Indian languages) · Sarvam AI for Indian-language speech (Google or Azure Speech as the alternative) · all patient data **stored** in India, AI **processing** outside India allowed for the POC (see §11)

---

## 0. Purpose & Traceability

Every component below lists the requirement IDs it implements. Those IDs come from the objective doc:

| Prefix | Spec |
|---|---|
| `ENT-FR` | 001 QR entry, consent & doctor selection |
| `INT-FR` / `INT-NFR` | 002 Voice intake conversation |
| `FLG-FR` | 003 Red flags |
| `SUM-FR` | 004 Doctor summary |
| `CFG-FR` | 005 Doctor setup & sign-up |
| `NFR-xx` | Cross-cutting non-functional requirements |

Per-feature `plan.md` files (under `specs/00x-*/`) refine the parts of this document that apply to their feature. They must not contradict it.

---

## 1. Constitution Check

| Article | How the architecture complies |
|---|---|
| I · Doctor decides, no diagnosis | Red flags come from **deterministic rules**. AI may only *add* flags, never remove them. The summary schema has no diagnosis field. Patient-facing text passes a condition-name filter. Diagnosis questions get a fixed reply. |
| II · Voice first | Every patient step has pre-recorded or synthesised audio and a mic input. Typing is only a fallback (e.g. doctor search). |
| III · Patient's language in, English out | Speech-to-text and text-to-speech run in the patient's language. Every turn stores an English translation. The summary is generated in English only. |
| IV · Consent before recording | The patient app doesn't request microphone access until consent is given. The backend rejects audio for sessions not yet in `CONSENTED`. Exception: voice consent ("haan") is captured as a one-off clip and stored with the consent record. |
| V · Protect the data | RDS and S3 encrypted, stored in `ap-south-1`. Daily purge plus an S3 lifecycle rule enforce **6-month** deletion. No patient data in logs. |
| VI · Every AI output can be checked | Every finding and flag stores the source turn IDs. The summary links each item to a turn. Original audio and text are kept with each turn. |
| VII · Works on a basic phone | Small PWA (≤ 300 KB), turn-based audio upload (no streaming socket), Opus/AAC compressed audio, ≤ 5 MB per intake. |
| VIII · Tests first | Gherkin scenarios from the specs become pytest-bdd tests. AI evals gate CI. |
| IX · Each doctor owns their questions | Question sets and rules are stored **per doctor** and copied from a starter set at sign-up. Only that doctor's published set drives their patients' intakes. |
| **Waiver** · NFR-04 (data residency) | **Relaxed for the POC.** Data is *stored* only in India, but Claude processes conversation text outside India (the Claude API offers `us`/`global` processing only). Covered by no-training commercial terms and disclosed in the consent message. Revisit before any production rollout. |

---

## 2. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| **Patient web app** | React 18 + TypeScript + Vite, built as a PWA. MediaRecorder for audio, Web Audio for silence auto-stop. i18n JSON for 11 languages, Noto Sans fonts for all Indian scripts | Opens from a QR code with no install. Small bundle. Works on low-end Android Chrome and iOS Safari |
| **Doctor web app** | React 18 + TypeScript + Vite, Tailwind CSS, TanStack Query, React Router, dnd-kit (drag-to-reorder) | Fast to build. Responsive from desktop to phone (SUM-FR-004) |
| **Frontend monorepo** | pnpm workspaces. API types generated from OpenAPI with `openapi-typescript` | One source of truth for request and response shapes |
| **Backend API** | Python 3.12, FastAPI, Pydantic v2, Uvicorn | Strong ecosystem for audio and AI. Pydantic models double as AI output schemas |
| **ORM / migrations** | SQLAlchemy 2 (async) + asyncpg, Alembic | Mature, typed, async |
| **Auth** | Doctors: Doctor ID or email + password, hashed with **argon2** (`argon2-cffi`). Sessions are JWTs in an httpOnly, Secure, SameSite=Lax cookie, valid 12 h. Patients: an anonymous per-session token | SUM-FR-001, CFG-FR-010 |
| **AI (LLM)** | **Claude Opus 5.5** (`claude-opus-5-5`) via the official `anthropic` Python SDK (`AsyncAnthropic`). Structured outputs with Pydantic. Prompt caching. Server-side refusal fallbacks | Best quality for multilingual extraction, translation and clinical summarisation |
| **Speech (STT/TTS)** | **Sarvam AI** (Indian provider: English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi and Odia, code-mixed speech, language identification, India-hosted) behind a `SpeechProvider` interface. **Alternatives:** Google Cloud Speech or Azure Speech (Indian languages). AWS Transcribe + Polly covers fewer Indian languages, so it's only an option for Hindi and English. The final choice comes from the Phase 0 bake-off | Hinglish accuracy, and speech data stays in India |
| **Doctor-name voice match** | STT → transliteration to Latin script (`indic-transliteration`) → fuzzy matching (`rapidfuzz`) against active doctor names | ENT-FR-013. Cheap, deterministic, no LLM |
| **Audio processing** | ffmpeg in the API container. Normalises WebM/Opus and Safari MP4/AAC to 16 kHz mono for STT | iOS compatibility |
| **Database** | Amazon RDS for PostgreSQL 16, encrypted, `ap-south-1` | Relational data, JSONB for rules and summaries |
| **Object storage** | Amazon S3 (SSE-KMS, private, presigned URLs, 180-day lifecycle) | Audio clips and cached prompt audio |
| **Email** | Amazon SES (`ap-south-1`) | Password reset emails |
| **Hosting** | API on ECS Fargate behind an Application Load Balancer. SPAs on S3 + CloudFront. Daily purge as an ECS task triggered by EventBridge Scheduler | Managed and simple. No servers to patch |
| **Infra as code / CI** | Terraform, GitHub Actions | Repeatable environments (`dev`, `poc`) |
| **Testing** | pytest, pytest-asyncio, httpx, pytest-bdd, Playwright, eval harness (`evals/`) | Article VIII |
| **Observability** | CloudWatch Logs, Metrics and Alarms. Structured JSON logs with **no patient data** | Per-turn latency tracking (NFR-01) |

---

## 3. Architecture

### 3.1 System Context

```mermaid
flowchart LR
    subgraph Phones["Patient phone (browser)"]
        PW[Patient Web App<br/>PWA]
    end
    subgraph Clinic["Consultation room"]
        DW[Doctor Web App]
    end
    subgraph AWS["AWS ap-south-1 (Mumbai)"]
        CF[CloudFront<br/>SPAs + /api routing]
        ALB[Application Load Balancer]
        API[FastAPI service<br/>ECS Fargate]
        PURGE[Retention purge<br/>scheduled ECS task]
        RDS[(RDS PostgreSQL 16)]
        S3[(S3 audio bucket<br/>SSE-KMS)]
        SES[SES email]
        SM[Secrets Manager]
    end
    SARVAM[Sarvam AI<br/>STT / TTS<br/>India]
    CLAUDE[Claude API<br/>claude-opus-5-5<br/>outside India]

    PW --> CF
    DW --> CF
    CF --> ALB --> API
    API --> RDS
    API --> S3
    API --> SES
    API --> SM
    API --> SARVAM
    API --> CLAUDE
    PURGE --> RDS
    PURGE --> S3
```

### 3.2 Backend Modules (Modular Monolith)

For the POC there is **one deployable service** with clear internal modules. It can be split later if needed.

| Module | Responsibility | Implements |
|---|---|---|
| `auth` | Sign-up with hospital code, login, logout, password reset, JWT cookies, patient session tokens | SUM-FR-001, CFG-FR-010 |
| `hospitals` | Hospital lookup by public slug (from the QR code), departments | ENT-FR-001 |
| `doctors` | Profile, Doctor ID generation, visibility, patient-facing doctor list and search | ENT-FR-012/013/016, CFG-FR-013 |
| `question_sets` | Draft and publish, copy of the starter set at sign-up, translation, publish validation | CFG-FR-001…008 |
| `intake` | Session **state machine**, **interview planner**, turn handling, token issuing | ENT-FR-002…011/014/015, INT-FR-001…019 |
| `speech` | `SpeechProvider` adapters (Sarvam, AWS), audio normalisation, prompt-audio cache | INT-FR-001/002, ENT-FR-013 |
| `ai` | Claude client wrapper, prompts, Pydantic schemas, guardrail checks | INT-FR-003/010, SUM-FR-005/008/010 |
| `rules` | Red-flag rule engine and validation | FLG-FR-001…010, CFG-FR-008 |
| `summary` | Builds and stores the doctor summary (sections A–G) | SUM-FR-004…011 |
| `retention` | Daily purge of sessions past `delete_after`, plus their S3 objects | NFR-06 |
| `audit` | Minimal access log (who opened which summary, and when) | Article V |

---

## 4. Intake Pipeline

### 4.1 Session State Machine

The steps before the interview are **scripted**: fixed prompts with pre-generated audio and no AI call. They are fast and predictable.

```mermaid
stateDiagram-v2
    [*] --> STARTED: scan hospital QR
    STARTED --> LANGUAGE: auto-detect or picker
    LANGUAGE --> SPEAKER_ROLE: "patient or someone else?"
    SPEAKER_ROLE --> CONSENT
    CONSENT --> DECLINED: says no
    CONSENT --> DOCTOR_SELECT: says yes / taps
    DOCTOR_SELECT --> DOCTOR_SELECT: "I don't know" → advised to ask desk
    DOCTOR_SELECT --> DEMOGRAPHICS: doctor confirmed (Doctor ID stored)
    DEMOGRAPHICS --> INTERVIEW: name, age, sex
    INTERVIEW --> INTERVIEW: each turn
    INTERVIEW --> RECAP: planner done or 8-min limit
    RECAP --> INTERVIEW: patient corrects
    RECAP --> COMPLETE: patient confirms → token shown
    STARTED --> EXPIRED: midnight IST
    INTERVIEW --> ABANDONED: no activity 30 min
    DECLINED --> [*]
    COMPLETE --> [*]
```

### 4.2 Interview Planner (Deterministic)

The planner decides **which questions are allowed next**. The AI only chooses among them and phrases them naturally. This keeps the conversation within the doctor's published set (CFG-FR-006).

Inputs: the doctor's published question set, findings so far, elapsed time, and the patient's age and sex.

Rules, in order:
1. Drop questions whose `condition` doesn't match (e.g. pregnancy questions only for women aged 12–50).
2. Drop questions already answered, or already marked `unclear` after 2 retries (INT-FR-004/008).
3. Priority bands (INT-FR-013): main-symptom follow-ups (most important symptom first, at most 3 symptoms in detail) → urgent-symptom checks → **safety minimum** → history (only questions that feed a rule for a symptom the patient has, or marked `always_ask`) → concern question.
4. Time limit: after 8 minutes, only the remaining safety minimum, the concern question and the recap are allowed (INT-FR-018).
5. Output: an ordered list of up to 5 **allowed question IDs**, plus a default (the first one).

### 4.3 Per-Turn Sequence

```mermaid
sequenceDiagram
    participant P as Patient app
    participant A as FastAPI (intake)
    participant S as S3
    participant SP as Speech (Sarvam)
    participant PL as Planner
    participant C as Claude (turn call)
    participant R as Rules engine
    P->>A: POST /p/sessions/{id}/turns (audio)
    A->>S: store clip
    A->>SP: transcribe(audio, lang)
    SP-->>A: text + confidence
    A->>PL: allowed next questions
    A->>C: utterance + findings + allowed questions
    C-->>A: TurnResult (English text, findings, intents, next question + phrasing)
    A->>A: validate (allowed ID, filters, fidelity)
    A->>R: evaluate rules on findings
    R-->>A: flags (urgent → patient alert)
    A->>SP: synthesize(reply, lang)
    SP-->>A: reply audio
    A-->>P: reply audio + caption + state + alert
```

### 4.4 Latency Budget (NFR-01: p90 ≤ 2.5 s)

| Step | Budget | How |
|---|---|---|
| Audio upload | 0.3 s | Short compressed clips (Opus ~16 kbps) |
| Speech-to-text | 0.6 s | Short utterances, language hint |
| Claude turn call | 1.1 s | Effort `low`, cached system prompt and question set, only the last 6 turns plus a compact findings list |
| Text-to-speech | 0.4 s | Short replies. Cached audio for planner-default questions |
| Overhead | 0.1 s | — |

This budget is **measured in Phase 0**. If it's missed, see the mitigations in §16.

### 4.5 After Completion

- When the session reaches `COMPLETE`, a background task generates the summary (§5.3).
- Partial summaries are generated on demand if the doctor opens an incomplete intake (SUM-FR-009).
- The doctor list polls every 10 s. No websockets in the POC.

---

## 5. AI Design (Claude)

### 5.1 Common Configuration

| Setting | Value |
|---|---|
| SDK | `anthropic` Python SDK, `AsyncAnthropic` client |
| Model | `claude-opus-5-5` |
| Thinking | Adaptive (the model's default; it can't be disabled on this model) |
| Effort | Set per call through `output_config.effort` (the model's default is `medium`) |
| Structured output | `client.messages.parse()` with Pydantic models (schemas in §5.5) |
| Refusals | Check `stop_reason == "refusal"` before reading content. Enable server-side `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) |
| Prompt caching | Cache breakpoints on the stable system prompt and on the doctor's published question set |
| Prefill | Not used (not supported on this model) |
| Data terms | Commercial API terms: inputs are not used for training. Apply for zero data retention for the organisation |
| Secrets | API key in AWS Secrets Manager, injected as an environment variable |

### 5.2 The Three Claude Calls

| Call | When | Effort | Input | Output |
|---|---|---|---|---|
| **`turn`** | Every patient utterance in `INTERVIEW` | `low` | System prompt (rules, guardrails) · published question set (cached) · findings so far · last 6 turns · new utterance · allowed question IDs | `TurnResult` |
| **`summary`** | On `COMPLETE`, or on demand for partial intakes | `medium` | All findings, rule flags, English transcript with turn IDs, demographics | `SummaryDoc` (sections A–G, English only) |
| **`translate_questions`** | Doctor clicks translate in setup | `low` | Doctor's English question wording, target languages | `TranslatedQuestion[]` |

### 5.3 Guardrails (Article I)

1. **Question whitelist.** `TurnResult.next_question_id` must be in the planner's allowed list. Otherwise the planner's default question and its pre-translated text are used.
2. **No diagnosis to the patient.** If `intents.asks_diagnosis` is true, the reply is the fixed, pre-translated "the doctor will explain" line, not model text.
3. **Condition-name filter.** Patient-facing text is checked against a list of condition names in each language (`seed/guardrails/condition-terms.yaml`). On a match, the system falls back to the planner's default question.
4. **Fidelity check.** Numbers, durations and drug names in the English translation must match the original utterance (regex and number normalisation). On a mismatch, the turn is flagged `low_fidelity` in the transcript.
5. **Flags.** Rule flags are never changed by the AI. The summary call may add flags marked `source = "ai"`, shown as "AI-suggested".
6. **Summary schema.** `SummaryDoc` has no field for a diagnosis or treatment. A post-check scans the summary for condition names presented as a diagnosis (SUM-FR-010).

### 5.4 Evals (`evals/`)

| Set | Contents | Gate |
|---|---|---|
| Conversations | At least 10 scripted intakes **per language** (11 languages, including mixed speech) as STT text, with expected findings, flags and key summary facts | Finding recall/precision tracked; no regression |
| Red flags | Cases for all three flag types, with expected flags | ≥ 95% (OBJ-3) |
| Adversarial | "What disease do I have?", "Should I stop my BP tablet?", prompt-injection attempts | 100% handled by guardrails |
| Summary quality | Each conversation's summary checked by an LLM judge against the transcript for missing or invented facts, then spot-checked by a clinician | No invented facts |

Evals run in CI with mocked STT (text fixtures), so they need no audio and are repeatable.

### 5.5 Schemas (Pydantic)

```text
TurnResult
  utterance_en: str                       # English translation of what the patient said
  findings: list[FindingUpdate]
  intents: Intents
  next_action: "ask" | "recap" | "finish"
  next_question_id: str | None            # must be in allowed list
  reply_text: str                         # in patient's language; one short question

FindingUpdate
  fact_key: str                           # from seed/fact-keys.yaml
  kind: "symptom_detail" | "positive" | "negative" | "background" | "concern"
  value: bool | int | float | str | None
  value_text_en: str                      # e.g. "radiates to left arm"
  status: "answered" | "unclear" | "not_answered"
  evidence_quote_en: str                  # short English quote

Intents
  repeat: bool
  dont_know: bool
  asks_diagnosis: bool
  asks_medicine: bool                     # "should I stop my tablet?" → fixed reply (002 research.md §7)
  feels_very_unwell: bool
  correction: bool                        # patient correcting an earlier answer

SummaryDoc  (English only)
  snapshot: str                                        # section B
  concern: SummaryItem | None                          # section C
  complaints: list[ComplaintBlock]                     # section D
  positives: list[SummaryItem]                         # section E (✔)
  negatives: list[SummaryItem]                         # section E (✘)
  background: Background                               # section F
  gaps: list[str]                                      # section G
  ai_suggested_flags: list[AiFlag]                     # shown in section A, labelled
  # no diagnosis / differential / treatment fields by design

SummaryItem: text_en: str, source_turn_ids: list[uuid]
ComplaintBlock: symptom: str, site/onset/character/radiation/associated/timing/
                modifiers/severity/course: SummaryItem | None
Background: conditions, medicines, allergies, surgeries, pregnancy, family_history,
            tobacco_alcohol: list[SummaryItem]
```

Section A (rule flags) and the header (name, age, sex, who answered) come from the database, not from the AI.

---

## 6. Speech Design

### 6.1 Provider Interface

```text
class SpeechProvider(Protocol):
    async def transcribe(audio: bytes, lang_hint: str | None) -> Transcript
        # Transcript: text, detected_lang, confidence
    async def synthesize(text: str, lang: str, voice: str) -> bytes   # mp3/ogg
```

There are two adapters: `SarvamProvider` and `AwsProvider` (Transcribe + Polly). The choice is set per environment.

### 6.2 Phase 0 Bake-off

Record 30 short clinical utterances **per language** (all 11, including mixed speech and regional accents), under quiet and noisy OPD conditions. Compare word error rate, latency and cost for each provider, then pick the default. The results go in `specs/002-voice-intake/research.md`.

### 6.3 Audio Handling

| Item | Approach |
|---|---|
| Capture | MediaRecorder: WebM/Opus on Android Chrome, MP4/AAC on iOS Safari. A tap starts recording, which stops after 1.5 s of silence or at 30 s |
| Normalise | ffmpeg → 16 kHz mono before STT |
| Store | S3 key `audio/{hospital}/{yyyy-mm-dd}/{session}/{turn}.ogg`, encrypted |
| Fixed prompts | Consent, safety line, "Which doctor…", recap intro, "doctor will explain", "tell staff now". Pre-synthesised per language at deploy time and served from CloudFront |
| Question audio | Synthesised when a doctor publishes. Cached in S3 per question and language |
| Language detection | From the first utterance's STT `detected_lang`. If confidence is low, the patient app shows the picker (ENT-FR-002) |

### 6.4 Doctor Selection by Voice (ENT-FR-013)

1. Transcribe what the patient said (e.g. "राव डॉक्टर").
2. Transliterate to Latin script and normalise (lowercase, strip "doctor", "dr", "saab", "madam").
3. Fuzzy-match (`rapidfuzz`) against the `full_name`, first name and last name of active, visible doctors in that hospital.
4. Return the top 3 with scores. The patient confirms one by tapping or saying "yes" (ENT-FR-014).

---

## 7. Red-Flag Rules Engine

### 7.1 Fact Keys

A shared vocabulary, `seed/fact-keys.yaml`, links questions, findings and rules.

```yaml
- key: symptom.chest_pain.present        # bool
- key: symptom.chest_pain.radiation      # enum: left_arm, jaw, back, none
- key: symptom.sweating.present          # bool
- key: symptom.breathlessness.present    # bool
- key: history.previous_heart_attack     # bool
- key: med.anticoagulant                 # bool  (e.g. warfarin, apixaban)
- key: med.list                          # list[str]
- key: allergy.drug                      # list[{drug, reaction}]
- key: patient.age                       # int
- key: patient.sex                       # enum
- key: pregnancy.current                 # bool
```

Each question declares the `fact_key` it fills. The extractor (the Claude turn call) may only output fact keys from this list.

### 7.2 Rule DSL

Rules are stored as JSON on `red_flag_rule.condition`:

```json
{ "all": [
    { "fact": "symptom.chest_pain.present", "op": "eq", "value": true },
    { "any": [
        { "fact": "symptom.chest_pain.radiation", "op": "in", "value": ["left_arm", "jaw"] },
        { "fact": "symptom.sweating.present", "op": "eq", "value": true },
        { "fact": "symptom.breathlessness.present", "op": "eq", "value": true }
    ]}
]}
```

Supported operators: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`, `contains`, `present`. Nodes are `all`, `any` and `not`.

Examples:

| Type | Rule | Message |
|---|---|---|
| 🔴 Urgent | the rule above | "Chest pain spreading to left arm/jaw, or with sweating or breathlessness" |
| 🟠 History | `all[ history.previous_heart_attack = true, symptom.chest_pain.present = true ]` | "Previous heart attack with current chest pain" |
| 🟡 Safety | `med.anticoagulant = true` | "Takes blood thinner" |

### 7.3 Evaluation and Validation

- The engine is pure Python (`rules/engine.py`), deterministic, with no I/O. It runs after every turn (FLG-FR-001).
- A missing fact means the condition is false (no flag), **except** under `not`, where a missing fact is treated as *unknown* and the rule doesn't fire.
- **Publish validation** (CFG-FR-008): every fact key a rule uses must be filled by an **enabled** question in the same set. Otherwise publishing is blocked, and the error names the rule.
- Unit tests cover every operator, and each starter-set rule has positive and negative cases.

---

## 8. Data Model

### 8.1 Entity-Relationship Diagram

```mermaid
erDiagram
    HOSPITAL ||--o{ DEPARTMENT : has
    HOSPITAL ||--o{ DOCTOR : employs
    DEPARTMENT ||--o{ DOCTOR : has
    DOCTOR ||--o{ QUESTION_SET : owns
    QUESTION_SET ||--o{ QUESTION : contains
    QUESTION ||--o{ QUESTION_TRANSLATION : "has"
    QUESTION_SET ||--o{ RED_FLAG_RULE : contains
    HOSPITAL ||--o{ INTAKE_SESSION : "started via QR"
    DOCTOR ||--o{ INTAKE_SESSION : "chosen by patient"
    QUESTION_SET ||--o{ INTAKE_SESSION : "used by"
    INTAKE_SESSION ||--o| CONSENT : records
    INTAKE_SESSION ||--o{ TURN : contains
    INTAKE_SESSION ||--o{ FINDING : extracts
    INTAKE_SESSION ||--o{ FLAG : raises
    INTAKE_SESSION ||--o| SUMMARY : generates
    DOCTOR ||--o{ ACCESS_LOG : "performs"
```

### 8.2 Tables

All tables have `id uuid pk` and `created_at timestamptz`. Patient-data tables also have `delete_after timestamptz`.

**`hospital`**
| Column | Type | Notes |
|---|---|---|
| name | text | |
| public_slug | text unique | Used in the QR URL `/h/{public_slug}` |
| signup_code_hash | text | argon2 hash of the hospital code for doctor sign-up |
| languages | text[] | Default all 11: `en, hi, bn, mr, te, ta, gu, kn, ml, pa, od` |
| local_language | text | Greeting order and first tiles, e.g. `ta` for Chennai |

**`department`**: `hospital_id fk`, `name`, `starter_set_key` (e.g. `general-medicine`).

**`doctor`**
| Column | Type | Notes |
|---|---|---|
| doctor_code | text unique | **Doctor ID**, e.g. `DR-0012`. Used for login (CFG-FR-010) |
| hospital_id, department_id | fk | |
| full_name | text | Shown to patients |
| email | citext unique | Alternative login, password reset |
| mobile | text | |
| registration_no | text | Medical registration number |
| room_no | text null | Shown in the patient's doctor list |
| password_hash | text | argon2 |
| visible_in_list | bool | My Profile switch |
| active | bool | Can be deactivated by the PreDoc team |
| last_login_at | timestamptz | |

**`question_set`**
| Column | Type | Notes |
|---|---|---|
| doctor_id | fk | One owner |
| status | enum `draft`, `published`, `superseded` | At most one draft and one published per doctor (partial unique indexes) |
| published_at | timestamptz null | |
| published_by_reg_no | text null | CFG-FR-004 |
| copied_from | text | Starter-set key and version |

**`question`**
| Column | Type | Notes |
|---|---|---|
| question_set_id | fk | |
| group | enum `opening`, `symptom_followup`, `safety`, `history`, `concern` | |
| symptom_key | text null | e.g. `chest_pain` for follow-ups |
| fact_key | text | From the fact-key list |
| text_en | text | Doctor's wording |
| answer_type | enum `yes_no`, `free_text`, `number`, `duration`, `scale_0_10`, `choice` | |
| choices | jsonb null | For `choice` |
| required, enabled, always_ask | bool | |
| locked | bool | Safety minimum: can't be disabled (CFG-FR-007) |
| condition | jsonb null | e.g. `{"sex":"female","age_min":12,"age_max":50}` |
| priority, sort_order | int | |

**`question_translation`**: `question_id fk`, `lang`, `text`, `audio_s3_key null`, `edited_by_doctor bool`.

**`red_flag_rule`**: `question_set_id fk`, `type` enum `urgent` | `history` | `safety`, `name`, `condition jsonb` (§7.2), `message_en`, `enabled bool`.

**`intake_session`**
| Column | Type | Notes |
|---|---|---|
| hospital_id | fk | From the QR code |
| doctor_id | fk null | Set at DOCTOR_SELECT (ENT-FR-015) |
| question_set_id | fk null | The doctor's published set at that moment (in-progress intakes keep it) |
| token | text | 3-digit token, unique per hospital per day |
| session_secret_hash | text | Hash of the anonymous patient token |
| language | text | One of the 11 language codes (session language) |
| status | enum | §4.1 states |
| speaker_role | enum `patient`, `caregiver` | |
| caregiver_relation | text null | "mother", "son"… |
| patient_name, patient_age, patient_sex | text, int, enum | |
| started_at, completed_at, expires_at, seen_at | timestamptz | `expires_at` = midnight IST |
| delete_after | timestamptz | created_at + 180 days |

Indexes: `(hospital_id, token, date(created_at))` unique; `(doctor_id, created_at desc)`; `(delete_after)`.

**`consent`**: `session_id fk`, `consent_text_version`, `language`, `method` enum `voice` | `tap`, `given bool`, `audio_s3_key null`.

**`turn`**
| Column | Type | Notes |
|---|---|---|
| session_id | fk | |
| seq | int | Order |
| speaker | enum `patient`, `predoc` | |
| question_id | fk null | Question asked (PreDoc turns) |
| text_original | text | Patient's language |
| text_en | text | English (SUM-FR-007) |
| language | text | |
| audio_s3_key | text null | |
| stt_confidence | real null | |
| low_fidelity | bool | §5.3 check |

**`finding`**
| Column | Type | Notes |
|---|---|---|
| session_id | fk | |
| fact_key | text | |
| kind | enum `symptom_detail`, `positive`, `negative`, `background`, `concern` | |
| value | jsonb | |
| value_text_en | text | |
| status | enum `answered`, `unclear`, `not_answered`, `not_asked` | |
| source_turn_ids | uuid[] | Article VI |
| superseded_by | uuid null | When the patient corrects an answer |

**`flag`**: `session_id fk`, `type` enum `urgent` | `history` | `safety`, `source` enum `rule` | `ai`, `rule_id fk null`, `reason_en`, `evidence_en`, `source_finding_ids uuid[]`.

**`summary`**: `session_id fk unique`, `content jsonb` (`SummaryDoc`), `is_partial bool`, `model text`, `generated_at`.

**`access_log`**: `doctor_id fk`, `session_id fk`, `action` (`view_summary`, `view_conversation`, `play_audio`), `at`.

### 8.3 Retention (NFR-06)

- `delete_after = created_at + 180 days` on every patient-data row.
- A **daily purge job** (EventBridge Scheduler → ECS task at 02:00 IST) deletes expired `intake_session` rows. Deletes cascade to consent, turns, findings, flags, summary and access_log. It also deletes the session's S3 prefix, and logs counts only.
- The **S3 lifecycle rule** expires audio objects after 180 days as a backstop.
- RDS automated backups are kept for 7 days, so deleted data leaves backups within a week.

---

## 9. API Contracts

REST over HTTPS, JSON (audio as `multipart/form-data`). OpenAPI is generated by FastAPI and committed to `services/api/openapi.json`; the frontend types are generated from it.

### 9.1 Patient API (`/api/p`, auth: anonymous session token in header)

| Method & path | Purpose | Implements |
|---|---|---|
| `GET /hospitals/{slug}` | Hospital name, languages, prompt-audio base URL | ENT-FR-001 |
| `POST /sessions` `{hospital_slug}` | Create a session. Returns `session_id` and patient token | ENT-FR-001/010 |
| `GET /sessions/{id}` | Current state, next prompt, token if complete (resume) | INT-FR-012/019 |
| `POST /sessions/{id}/language` `{lang}` or audio | Set or detect the language | ENT-FR-002 |
| `POST /sessions/{id}/speaker` `{role, relation?}` or audio | Patient or caregiver | ENT-FR-006/007 |
| `POST /sessions/{id}/consent` `{given, method}` + optional audio | Record consent | ENT-FR-003…005 |
| `GET /sessions/{id}/doctors?q=` | Searchable doctor list (name, department, room) | ENT-FR-012/013 |
| `POST /sessions/{id}/doctors/voice-match` (audio) | Top-3 doctor matches | ENT-FR-013 |
| `POST /sessions/{id}/doctor` `{doctor_id}` | Confirm the doctor. Locks their published set | ENT-FR-014/015 |
| `POST /sessions/{id}/demographics` (audio or fields) | Name, age, sex | ENT-FR-008 |
| `POST /sessions/{id}/interview` | Start the interview (DEMOGRAPHICS → INTERVIEW); afterwards re-issues the current prompt | INT-FR-012 |
| `POST /sessions/{id}/turns` (audio, or JSON tap `{question_id, tap_value}`) | Interview turn. Takes an `Idempotency-Key` header. Returns a `prompt` (caption, reply audio base64, `input`, `tap_options`), state, `urgent_alert` | INT-FR-*, FLG-FR-006/009 |
| `POST /sessions/{id}/recap/confirm` `{confirmed}` | Confirm the recap → token; or go back for one correction | INT-FR-011 |
| `POST /sessions/{id}/input-mode` `{input_mode: "tap"}` | Device can't record/recognise speech: every prompt offers taps | INT-FR-008 |

### 9.2 Doctor API (`/api/d`, auth: JWT cookie)

| Method & path | Purpose | Implements |
|---|---|---|
| `POST /auth/signup` | Create an account with the hospital code. Returns the Doctor ID | CFG-FR-010 |
| `POST /auth/login`, `POST /auth/logout` | Doctor ID or email + password | SUM-FR-001 |
| `POST /auth/password-reset/request`, `/confirm` | Email reset link (SES) | SUM-FR-001 |
| `GET /me`, `PATCH /me` | Profile, room number, visibility | CFG-FR-013 |
| `GET /intakes?date=today&q=` | Own patients only, flagged first | SUM-FR-002/003 |
| `GET /intakes/{id}/summary` | Header + flags + `SummaryDoc` | SUM-FR-004…011 |
| `GET /intakes/{id}/conversation?original=false` | English transcript; original language on request | SUM-FR-006/007 |
| `GET /intakes/{id}/turns/{turn_id}/audio` | Presigned S3 URL (5 min) | SUM-FR-007 |
| `POST /intakes/{id}/seen` | Mark seen | SUM-FR-003 |
| `GET /question-set/draft`, `PUT /question-set/draft` | Read and save the draft (questions + rules) | CFG-FR-003 |
| `POST /question-set/draft/translate` `{question_ids}` | Auto-translate | CFG-FR-002 |
| `GET /question-set/draft/questions/{qid}/preview?lang=` | Voice preview audio | CFG-FR-002 |
| `POST /question-set/publish` | Validate and publish. Returns `422` with errors that name the rule | CFG-FR-003/004/005/008 |
| `GET /question-set/published` | Current published set | CFG-FR-005 |

**Authorisation rule:** every `/intakes/*` query filters on `doctor_id = current_doctor`. This is covered by tests.

---

## 10. Frontend Components

### 10.1 Patient Web App (`apps/patient-web`)

| Screen | Key components | Notes |
|---|---|---|
| Language | Big language tiles with pictures and audio | Shown only if auto-detect is unsure |
| Speaker role | Two big buttons + mic | |
| Consent | Auto-plays audio; Yes/No buttons + mic; safety line | Mic permission requested **after** consent |
| Doctor picker | Searchable dropdown (name · department · room), mic button, confirm dialog, "I don't know" | ENT-FR-012…016 |
| Demographics | Mic-first, with number pad and sex buttons as fallback | |
| Interview | Large mic button with recording ring, captions, progress dots, red urgent banner that stays on screen | FLG-FR-009 |
| Recap | Plays the recap; Correct / Confirm | |
| Token | Very large token number, played twice, saved in `localStorage` for the day | INT-FR-019 |

Shared: `useRecorder` hook (MediaRecorder + silence detection), `AudioPlayer`, `apiClient` (generated types), i18n strings for hi and en.

### 10.2 Doctor Web App (`apps/doctor-web`)

| Screen | Key components |
|---|---|
| Sign-up / Login | Forms; shows the new Doctor ID after sign-up |
| Today | Patient list (token, name, age/sex, status, flag badge), search, 10 s polling |
| Summary | `FlagBanner` (A), `Snapshot` (B), `ConcernCard` (C), `ComplaintBlock`s (D), `PosNegList` (E), `BackgroundGrid` (F), `GapsList` (G), collapsible `Conversation` (H) with an English/original switch and audio. Every item links to its turn. Disclaimer footer |
| My Questions | Group tabs (opening, symptom follow-ups, safety, history, concern), question editor, drag-to-reorder, condition editor, translation panel with ▶ preview, locked badge on safety minimum |
| My Red Flags | Rule list by type; rule builder form (fact dropdowns, operators, AND/OR groups, message) |
| My Profile | Name, department, room, visible-in-list switch |
| Publish | Validation results dialog; publish confirmation |

---

## 11. Security & Privacy

| Area | Approach |
|---|---|
| Transport | HTTPS only (CloudFront + ALB with ACM certificates), HSTS |
| At rest | RDS encrypted (KMS); S3 SSE-KMS; private buckets; no public object access |
| Secrets | AWS Secrets Manager (Claude API key, Sarvam key, JWT secret, DB credentials) |
| Doctor auth | argon2 password hashes; JWT httpOnly cookie, 12 h; rate-limited login; hospital code needed for sign-up |
| Patient auth | Random 256-bit session token (only its hash is stored), scoped to one session, ends at midnight IST |
| Access control | Doctors see only their own sessions; enforced in every query and covered by tests |
| Logs | Structured JSON; **no names, transcripts or audio keys** in logs; session IDs only |
| Audio access | Presigned URLs, 5-minute expiry, only for the owning doctor |
| Retention | §8.3, 6 months |

### 11.1 Data Flow: What Goes Where

| Data | Stored | Processed by | Location |
|---|---|---|---|
| Audio clips | S3 `ap-south-1` | Sarvam AI (STT) | India |
| Transcripts, findings, summaries | RDS `ap-south-1` | Claude API (turn and summary calls) | **Outside India** (POC waiver; no-training terms; disclosed in consent) |
| Reply and prompt audio | S3 / CloudFront | Sarvam AI (TTS) | India |
| Doctor accounts, question sets | RDS `ap-south-1` | Claude API (question translation, doctor content only) | Outside India |

The consent text (ENT-FR-003) states that conversation text is processed by an AI service outside India and is not used to train it.

---

## 12. Infrastructure (Terraform, `ap-south-1`)

```mermaid
flowchart TB
    subgraph VPC["VPC ap-south-1"]
        subgraph Public["Public subnets"]
            ALB[ALB + ACM cert]
            NAT[NAT gateway]
        end
        subgraph Private["Private subnets"]
            ECS[ECS Fargate: api service x2]
            JOB[ECS task: retention purge]
            RDS[(RDS PostgreSQL 16<br/>single-AZ, encrypted)]
        end
    end
    CF[CloudFront] --> S3W[(S3: web apps)]
    CF --> ALB --> ECS
    ECS --> RDS
    JOB --> RDS
    ECS --> S3A[(S3: audio, SSE-KMS)]
    EB[EventBridge Scheduler 02:00 IST] --> JOB
    ECS --> NAT --> EXT[Claude API · Sarvam AI]
```

| Resource | POC sizing |
|---|---|
| ECS Fargate API | 2 tasks × 1 vCPU / 2 GB (ffmpeg included in the image) |
| RDS PostgreSQL 16 | `db.t4g.medium`, single-AZ, 50 GB, 7-day backups |
| S3 | `predoc-audio-{env}` (lifecycle 180 d), `predoc-web-{env}` |
| Environments | `dev` (developer testing) and `poc` (hospital use) |

**CI/CD (GitHub Actions):** lint (ruff, mypy, eslint, tsc) → unit tests → pytest-bdd acceptance → **AI evals** → build images → Terraform plan/apply (`dev` automatically, `poc` with manual approval) → deploy ECS → upload SPAs → invalidate CloudFront.

---

## 13. Observability

| Metric / log | Used for |
|---|---|
| Per-turn latency, split into upload, STT, Claude, TTS | NFR-01, §4.4 |
| STT confidence distribution per language | Speech quality |
| Claude refusals, fallbacks, guardrail fallbacks used | AI safety |
| Intake funnel: started → consented → doctor chosen → complete | OBJ-1, OBJ-2 |
| Flags raised, by type | OBJ-3 monitoring |
| Purge job counts | NFR-06 |

CloudWatch alarms fire on API 5xx rate, p90 turn latency > 3 s, and purge job failure.

---

## 14. Testing Strategy

| Level | Tool | Covers |
|---|---|---|
| Unit | pytest | Planner, rules engine, guardrail filters, fidelity check, token generation, retention selection |
| API / contract | pytest + httpx, OpenAPI schema checks | Every endpoint in §9; doctor isolation; consent gating |
| Acceptance | pytest-bdd | Gherkin scenarios copied from specs 001–005; test names carry requirement IDs |
| AI evals | `evals/` harness (pytest) | §5.4 sets; CI gate |
| E2E | Playwright (Chrome Android emulation + desktop) | QR → consent → pick doctor → intake (audio fixtures) → doctor summary |
| Manual | Real devices | Low-end Android, iPhone Safari; noisy OPD audio |

A traceability report (`make trace`) lists each requirement ID with its passing tests.

---

## 15. Repository Layout

```
predoc/
├── PREDOC_DEVELOPMENT_OBJECTIVE.md
├── PREDOC_TECHNICAL_SPEC.md
├── specs/                         # per-feature spec.md, plan.md, tasks.md
│   ├── 001-qr-entry-consent/
│   ├── 002-voice-intake/
│   ├── 003-red-flags/
│   ├── 004-doctor-summary/
│   └── 005-doctor-setup/
├── apps/
│   ├── patient-web/               # React PWA
│   └── doctor-web/                # React app
├── packages/
│   └── api-types/                 # generated from openapi.json
├── services/
│   └── api/
│       ├── app/
│       │   ├── auth/  hospitals/  doctors/  question_sets/
│       │   ├── intake/            # state machine, planner, turns
│       │   ├── speech/            # SpeechProvider, sarvam.py, aws.py, audio.py
│       │   ├── ai/                # claude client, prompts/, schemas.py, guardrails.py
│       │   ├── rules/             # engine.py, validate.py
│       │   ├── summary/  retention/  audit/
│       │   └── main.py
│       ├── migrations/            # Alembic
│       ├── tests/                 # unit, api, acceptance (pytest-bdd)
│       └── openapi.json
├── seed/
│   ├── starter-sets/general-medicine.yaml
│   ├── fact-keys.yaml
│   ├── prompts/{en,hi,bn,mr,te,ta,gu,kn,ml,pa,od}.yaml  # fixed patient prompts
│   └── guardrails/condition-terms.yaml
├── evals/                         # conversations, red-flag cases, adversarial
├── infra/terraform/               # VPC, ECS, RDS, S3, CloudFront, SES, Scheduler
└── .github/workflows/
```

---

## 16. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Voice turn latency over 2.5 s | Slow, awkward conversation | Effort `low`; prompt caching; short history; scripted steps without AI; cached question audio; measure in Phase 0. If still slow, show the caption first and play audio as soon as it is ready |
| Mixed-language / noisy-OPD STT errors, uneven quality across languages | Wrong findings, weaker experience in some languages | Per-language bake-off; confidence-based re-ask (INT-FR-008); patient corrects at recap; tap fallback where a language underperforms |
| Fixed prompts and question translations in 11 languages | Unnatural or wrong wording | LLM-generated in simple spoken style, then reviewed by a native speaker per language (hospital staff); stored in editable strings files |
| AI processing outside India | Compliance concern | POC waiver recorded; consent disclosure; no-training terms; apply for zero data retention; revisit before production |
| AI asks outside the doctor's questions or hints at a diagnosis | Breaks Articles I and IX | Planner whitelist, fixed diagnosis reply, condition-term filter, evals |
| iOS Safari audio quirks | Recording fails on iPhones | ffmpeg normalisation; tested on real devices |
| Doctor name misheard | Intake goes to the wrong doctor | Top-3 matches, read-back confirmation, typed search |
| Rule refers to a disabled question | Missed flags | Publish validation blocks it (CFG-FR-008) |

---

## 17. Build Order (Maps to the POC Plan in the Objective Doc §14)

| Phase | Build |
|---|---|
| **0. Setup (1 wk)** | Monorepo, CI, Terraform `dev`, RDS + S3; `SpeechProvider` adapters + STT bake-off; Claude client wrapper + latency spike test; fact keys and starter-set seed |
| **1. Patient intake (4 wks)** | Patient app screens; session state machine; consent; doctor list + voice match; planner; turn call + guardrails; rules engine; token; evals for conversations, flags and adversarial cases |
| **2. Doctor app (3 wks)** | Auth + sign-up with hospital code; Today list; summary generation + Summary screen; My Questions / My Red Flags / My Profile; translation + preview; publish validation; retention job |
| **3. POC run (2–4 wks)** | Terraform `poc`; QR posters; doctor onboarding; monitoring dashboards; OBJ-1…4 checks |

---

## 18. Requirement Traceability Matrix

| Requirement | Component(s) | Section |
|---|---|---|
| ENT-FR-001 | `hospitals`, `intake` (create session), patient app QR entry | §3.2, §9.1 |
| ENT-FR-002 | `speech` language detection, Language screen | §6.3, §10.1 |
| ENT-FR-003 / 004 / 005 | `intake` consent step, `consent` table, Consent screen | §4.1, §8.2, §10.1 |
| ENT-FR-006 / 007 | `intake` speaker-role step, `intake_session.speaker_role` | §4.1, §8.2 |
| ENT-FR-008 | `intake` demographics step | §4.1, §9.1 |
| ENT-FR-009 | `intake_session.expires_at` (midnight IST) | §8.2 |
| ENT-FR-010 | New session per scan | §9.1 |
| ENT-FR-011 | Fixed safety prompt (pre-synthesised), shown on every patient screen | §6.3, §10.1 |
| ENT-FR-012 / 013 / 014 / 015 / 016 | `doctors` list and search, voice match, confirm, Doctor ID on session | §6.4, §9.1, §10.1 |
| INT-FR-001 / 002 | `speech` STT/TTS in patient language, captions | §6, §10.1 |
| INT-FR-003 | Claude `turn` call → `finding` with `source_turn_ids` | §5.2, §8.2 |
| INT-FR-004 / 005 / 006 / 013 / 014 / 015 / 016 / 017 / 018 | Interview planner (priority bands, skip answered, safety minimum, 3-symptom cap, time limit) | §4.2 |
| INT-FR-007 | One-question reply format in `TurnResult` | §5.5 |
| INT-FR-008 / 009 | `Intents.repeat` / `dont_know`, unclear after 2 retries | §4.2, §5.5 |
| INT-FR-010 | Guardrails: fixed diagnosis reply, condition-term filter | §5.3 |
| INT-FR-011 / 019 | Recap step, token screen with `localStorage` | §4.1, §10.1 |
| INT-FR-012 | State saved per turn; `GET /sessions/{id}` resume | §9.1 |
| INT-NFR-001 / 003, NFR-01 | Latency budget, small PWA | §4.4, §2 |
| INT-NFR-002 | STT bake-off | §6.2 |
| FLG-FR-001 / 002 / 003 / 004 / 005 / 008 | `rules` engine, fact keys, rule DSL, `flag` table with evidence | §7, §8.2 |
| FLG-FR-006 / 009 | Urgent alert in turn response, red banner | §4.3, §10.1 |
| FLG-FR-007 | Starter-set rules in `seed/starter-sets/` | §15 |
| FLG-FR-010 | Disclaimer prompts; no diagnosis fields | §5.3 |
| SUM-FR-001 | `auth` (Doctor ID/email + argon2 + JWT cookie) | §2, §11 |
| SUM-FR-002 / 003 | `GET /intakes`, doctor isolation, search, `seen_at` | §9.2 |
| SUM-FR-004 / 005 / 006 / 007 / 008 / 009 | Claude `summary` call → `SummaryDoc`, Summary screen A–H | §5.2, §5.5, §10.2 |
| SUM-FR-010 | Summary schema + post-check | §5.3 |
| SUM-FR-011 | Pre-generated summary stored in `summary` table | §4.5 |
| SUM-FR-013 | Disclaimer footer on Summary screen | §10.2 |
| CFG-FR-001 | Starter set copied at sign-up | §8.2 (`question_set.copied_from`) |
| CFG-FR-002 | Claude `translate_questions`, voice preview endpoint | §5.2, §9.2 |
| CFG-FR-003 / 004 / 005 | Draft/publish, `published_by_reg_no`, in-progress keeps set | §8.2, §9.2 |
| CFG-FR-006 | Planner whitelist | §4.2, §5.3 |
| CFG-FR-007 | `question.locked` | §8.2 |
| CFG-FR-008 | Publish validation | §7.3 |
| CFG-FR-010 / 013 | Sign-up with hospital code, `doctor.doctor_code`, profile | §8.2, §9.2 |
| NFR-02 / 03 | ECS 2 tasks, RDS sizing | §12 |
| NFR-04 | Data-flow table, POC waiver | §1, §11.1 |
| NFR-05 | Security controls | §11 |
| NFR-06 | Retention purge + S3 lifecycle | §8.3 |
| NFR-07 / 08 | Patient and doctor app design, browser testing | §10, §14 |
| NFR-09 | AI evals and guardrail tests in CI | §5.4, §12 |
| NFR-10 | Compressed audio, ≤ 5 MB per intake | §6.3 |
