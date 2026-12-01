# PreDoc

**Voice-first patient intake.** A patient scans a QR code in the waiting room, answers the
doctor's own questions out loud in their own language, and the doctor opens a structured,
English summary — complaint in the patient's own words, red flags, severity, history, and the
full transcript — before the consultation starts.

**Live demo:** https://predoc-health.vercel.app

**Pitch deck:** [`pitch/PreDoc-pitch-deck.pdf`](pitch/PreDoc-pitch-deck.pdf) — source in [`pitch/deck.html`](pitch/deck.html); re-export with `node scripts/build-deck.mjs`.

## Quick start

One command, no configuration:

```bash
docker compose up
```

Then open **http://localhost:3000**. The landing screen offers two views:

- **Patient experience** — the full journey: language → consent → doctor → demographics →
  11-question voice interview → recap → queue token.
- **Doctor view** — a completed intake, with findings, red flags and the whole conversation.

```mermaid
flowchart LR
    L["Language"] --> C["Consent"] --> D["Doctor"] --> G["Demographics"]
    G --> I["11-question voice interview"] --> R["Recap"] --> T["Queue token"]
    T -.->|"same browser, same origin"| DV["Doctor view"]
```

**No API keys, no `.env` file and no backend are required.** The interview engine, the question
sets, the doctor roster and the demo conversation are all compiled into the client bundle, so the
app starts and shows its main screen with nothing configured. `.env.example` documents the single
optional variable (`PORT`, for the local dev servers only).

The only outbound request the app makes is to Google Fonts for typography. It is non-blocking —
with no internet the app still works end to end and falls back to system fonts.

Without Docker:

```bash
npm install
npm run dev:demo      # vite dev server on http://localhost:5175
```

`make demo` does the same; `make help` lists the other targets (`patient`, `lint`, `typecheck`,
`test-e2e`, …).

## Architecture

`apps/patient-web/src/engine/` is a client-side port of what used to be a FastAPI + Postgres
backend (`services/api/`, now removed): the interview question planner, an offline keyword/intent
model, doctor voice-match, demographic parsing, and recap/token logic. `apps/patient-web/src/
services/apiClient.ts` keeps the exact same function names and shapes every page already called —
it now delegates to that local engine instead of making HTTP requests. Every doctor's question set
(`apps/patient-web/src/engine/data/question-set-*.json`, plus the demo doctor's set inside
`engine/data/demo-conversation.json`) and the hospital/doctor roster
(`engine/data/hospital.json`) are static JSON bundled with the app. Session state (findings, the
current question, elapsed time, …) lives in memory and is mirrored to `localStorage` so a reload
in the same browser tab resumes correctly — it does not survive a different device or a cleared
cache.

```mermaid
flowchart TB
    subgraph Browser["Browser (everything runs client-side)"]
        subgraph PW["apps/patient-web"]
            Pages["Pages"] --> API["services/apiClient.ts<br/>(same function names as the old HTTP API)"]
            API --> Engine["engine/<br/>planner · offlineTurnModel · findings<br/>voiceMatch · recap · session"]
            Engine --> Data[("engine/data/*.json<br/>question sets · hospital roster<br/>demo conversation")]
        end
        Engine -->|"mirror session state"| LS[("localStorage")]
        subgraph DW["apps/doctor-web"]
            DAPI["services/apiClient.ts"] --> HL["highlights.ts<br/>'Worth looking at first'"]
        end
        LS -->|"completed intakes"| DAPI
    end
    Fonts["Google Fonts (optional, non-blocking)"] -.-> Browser
```

This is a **prototype**: a fully static, offline demo of the patient-facing conversational flow,
with no database and no server process. See `.specify/memory/constitution.md`'s "Current
Deployment Mode" section for what that gives up versus a real deployment, and `specs/00x-*/` for
the per-feature specs (some requirements there carry a 2026-11-29 amendment note where this
build's guarantee is reduced from what a real backend would provide).

### How it is served

`docker compose up` builds `apps/demo-web` (which compiles `apps/patient-web` and
`apps/doctor-web` from source) into static files and serves them with nginx on port 3000.
`/h/{slug}`, `/s/{id}` and `/doctor` are client-side routes, so nginx falls back to `index.html`
for them — see `docker/nginx.conf`.

```mermaid
flowchart LR
    subgraph Build["docker compose up"]
        PWS["apps/patient-web"] --> DWB["apps/demo-web build"]
        DWS["apps/doctor-web"] --> DWB
        DWB --> Static["Static files"]
    end
    Static --> Nginx["nginx :3000"]
    Req["Request /h/{slug}, /s/{id}, /doctor"] --> Nginx
    Nginx -->|"fallback"| Index["index.html<br/>(client-side router)"]
```

### The scripted presenter flow

For a live demo, `apps/demo-web`'s "Patient experience" card wraps the real patient app in a
`ScriptedDemoProvider` (`apps/patient-web/src/services/ScriptedDemoContext.tsx`): tapping "Press to
answer" plays a convincing listening/processing animation and then feeds the next predetermined
line from `apps/patient-web/src/engine/data/demo-conversation.json` straight into the local
engine — no real
microphone or speech recognition involved, so the same journey (chest pain radiating to the arm,
Dr. Siddarth Menon, patient Suresh Pawar) plays back identically every time, in any of
the five offered languages (`OFFERED_LANGUAGES` in `services/prompts.ts`: Hindi, English, Tamil,
Telugu and Kannada — the last three machine-translated and not yet native-reviewed). Running `apps/patient-web` on its own (`npm run dev:patient`,
`:5173`) is unaffected by any of this — real typed/tapped answers are still understood by the
ported offline model, just not real transcribed speech (no speech-to-text model exists in this
static build; that was already the case before the backend was removed — see
`apps/patient-web/src/engine/fakeSpeech.ts`'s header comment for why).

```mermaid
sequenceDiagram
    actor Presenter
    participant UI as Patient app UI
    participant SDP as ScriptedDemoProvider
    participant Script as demo-conversation.json
    participant Engine as Local engine

    Presenter->>UI: Tap "Press to answer"
    UI->>SDP: Request an answer
    SDP-->>UI: Listening / processing animation
    SDP->>Script: Take next predetermined line
    Script-->>SDP: Answer in the chosen language
    SDP-->>UI: Show captured answer
    Presenter->>UI: Confirm (or Retry)
    UI->>Engine: Submit answer
    Engine-->>UI: Next question
```

### Doctor web app

`apps/doctor-web` (`npm run dev:doctor`, `:5174`) now reads completed intakes straight out of the
same `localStorage` the patient app writes (`apps/doctor-web/src/services/apiClient.ts`), so it
works in this static build. Open an intake by its token, or pick it from the list.

The summary leads with **"Worth looking at first"** — `src/services/highlights.ts` decides what to
surface: the red flag the patient raised, a volunteered symptom from the top of the shared symptom
vocabulary, a severity of 7+/10, a yes to a question whose answer changes management (radiation,
exertion, sweating), and the standing history/medicines/allergies that change what can safely be
prescribed. Each row states why it was raised. These are **reading-order rules, not clinical
inference** — nothing is combined into a score, a suggestion or a likelihood, and the page says so.
The full findings list, the whole questionnaire and the raw conversation are all one tap away.

```mermaid
flowchart LR
    Intake[("Completed intake")] --> H{"highlights.ts<br/>reading-order rules"}
    H --> RF["Red flag the patient raised"]
    H --> VS["Volunteered top-vocabulary symptom"]
    H --> SV["Severity 7+/10"]
    H --> MG["Yes to a management-changing question<br/>(radiation, exertion, sweating)"]
    H --> HX["History, medicines, allergies"]
    RF & VS & SV & MG & HX --> W["'Worth looking at first'<br/>(each row says why)"]
    W -.->|"one tap"| Full["Full findings · questionnaire · raw conversation"]
```

Because there is no backend, the doctor view only sees intakes completed **in the same browser
profile, on the same device, at the same origin**. In `apps/demo-web` both views share an origin so
a just-submitted intake appears immediately; running `apps/patient-web` (:5173) and
`apps/doctor-web` (:5174) separately gives each its own storage and the doctor view will look
empty.

```mermaid
flowchart TB
    subgraph Same["apps/demo-web: one origin"]
        P1["Patient view"] --> S1[("localStorage")] --> D1["Doctor view ✅ sees intake"]
    end
    subgraph Separate["Separate dev servers: two origins"]
        P2["patient-web :5173"] --> S2[(":5173 localStorage")]
        D2["doctor-web :5174"] --> S3[(":5174 localStorage")]
        S3 --> E2["Doctor view ❌ looks empty"]
    end
```

## Developing the engine

`apps/patient-web/src/engine/` is organized to mirror the Python modules it replaces, so a change
to clinical logic can be traced back to its origin:

| Engine file | Mirrors |
|---|---|
| `planner.ts` | the old `app/intake/planner.py` question-sequencing bands |
| `offlineTurnModel.ts` | the old `app/ai/offline.py` keyword/intent extraction |
| `numbers.ts`, `parsing.ts` | the old `app/ai/numbers.py`, `app/intake/parsing.py` |
| `findings.ts` | the old `app/intake/findings.py` merge/supersede logic |
| `voiceMatch.ts` | a rewrite of `app/doctors/voice_match.py` (plain JS Levenshtein instead of `rapidfuzz`/`indic_transliteration`) |
| `recap.ts` | the old template-recap fallback in `app/intake/interview.py` |
| `session.ts` | the old `app/intake/{router,interview_router,interview}.py` session lifecycle |

### The demo conversation is one table

`apps/patient-web/src/engine/data/demo-conversation.json` is the **single source of truth** for the
scripted journey: one row per turn, holding the question, its answer(s) and every offered
language's wording side by side. `engine/data/questionSets.ts` derives the demo doctor's question
set from the `question` half; `apps/demo-web/src/data/demoScript.ts` derives the presenter script
from the `answers` half. Edit the JSON — never either derivation.

```mermaid
flowchart LR
    J[("demo-conversation.json<br/>one row per turn")]
    J -->|"question half"| Q["engine/data/questionSets.ts"] --> QS["Demo doctor's question set"]
    J -->|"answers half"| S["demo-web/src/data/demoScript.ts"] --> P["Presenter script<br/>(ScriptedDemoProvider)"]
    P -->|"feeds next line"| E["Local engine"]
    QS --> E
```

Every question is answered straight, on the first ask. `answers` is still a list because the
engine and the presenter provider both support a step answered more than once (a re-ask after an
unparsed or deflected reply), but no row needs one. The old layout split questions and answers
across two files joined by a bare id string, so a question could never be read beside the answer
it receives.

Answer wording is load-bearing. Each line must parse under `engine/offlineTurnModel.ts` (yes/no
tokens, duration unit words, the 0–10 scale) **and** avoid the guardrail cue phrases — a cue hit
suppresses the finding and re-asks the question, so e.g. a free-text answer containing "serious",
"गंभीर" or "बीमारी" would silently drop the finding. Every answer carries a `note` saying what it
has to mean. The all-languages e2e spec enforces it, and asserts outright that no scripted answer
ever trips the guardrail — a wording regression is otherwise invisible, because the journey still
completes and still reaches a token.

```mermaid
flowchart TD
    A["Scripted answer line"] --> P{"Parses under<br/>offlineTurnModel.ts?"}
    P -->|"no"| RA["Re-ask the question"]
    P -->|"yes"| G{"Contains a guardrail<br/>cue phrase?"}
    G -->|"yes"| SUP["Finding suppressed + re-ask<br/>(silent wording regression)"]
    G -->|"no"| OK["Finding recorded ✅"]
```

`npm run typecheck -w @predoc/patient-web` and `npm run lint -w @predoc/patient-web` (or `make
typecheck` / `make lint` for every app) are the fast feedback loop while changing any of this.

## Tests

- `apps/patient-web/tests/e2e/` — drives `apps/patient-web` directly (tap-mode, free-text voice
  answers via the ported offline model, consent/decline/dead-end paths).
- `apps/demo-web/tests/e2e/` — drives the **scripted** "Press to answer" presenter journey
  (English and Hindi) through `apps/demo-web`, including regression coverage for two real bugs
  found while building this: the capture control used to auto-commit instead of waiting for an
  explicit Confirm/Retry tap, and `Demographics.tsx` kept showing a fresh capture button even
  after a field was already answered — both let a stray extra tap silently consume the *next*
  line of the fixed script queue and misattribute it to the wrong question.

`make test-e2e` runs both suites (or `npm run test:e2e -w @predoc/patient-web` /
`-w @predoc/demo-web` individually).
