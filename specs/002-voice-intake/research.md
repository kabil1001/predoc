# Research: Voice Intake Conversation

**Feature**: 002-voice-intake | **Date**: 2026-11-26

No `[NEEDS CLARIFICATION]` markers remained in `spec.md` or `plan.md`'s Technical Context. `PREDOC_TECHNICAL_SPEC.md` already settles the main decisions, recorded in §1–§6 below. §7–§11 cover gaps it leaves open (medicine-question intent, tap fallback, interview clock, resume state, token allocation), decided here so they aren't re-derived at implementation time.

## 1. The interview planner is deterministic, not AI-driven

- **Decision**: A code-side planner (`services/api/app/intake/planner.py`) computes the ordered list of allowed next questions from the doctor's published set, findings so far, elapsed time, and the patient's age/sex. The Claude `turn` call may only choose among — and rephrase — that list; it cannot propose a question outside it.
- **Rationale**: This is Constitution Article IX's enforcement mechanism (each doctor owns their questions) and Article I's (no AI-decided clinical content). `PREDOC_TECHNICAL_SPEC.md` §4.2 specifies this exact design, including the priority bands (main symptoms → urgent checks → safety minimum → history → concern) and the 3-symptom/8-minute caps from FR-018.
- **Alternatives considered**: Giving the LLM the full question set and trusting it to sequence and select (rejected — no deterministic guarantee it stays within the doctor's set, and no way to prove it in an audit); a rules engine with no LLM involvement at all (rejected — natural free-form symptom descriptions and rephrasing still need an LLM to extract findings and phrase replies naturally).

## 2. One Claude call per turn, not a multi-step agent loop

- **Decision**: Exactly one `turn` call (`claude-opus-5-5`, effort `low`, structured output via `client.messages.parse()`) per patient utterance, given the system prompt (cached), the doctor's published question set (cached), the last 6 turns, the findings so far, and the planner's allowed-question list; it returns `TurnResult` in one shot.
- **Rationale**: Meets the ≤2.5 s p90 latency budget (§4.4) — a multi-step agent loop (e.g., separate extraction, then separate phrasing calls) would blow the budget. A single structured call with a fixed schema is also easier to guardrail and audit (Article VI).
- **Alternatives considered**: Separate calls for extraction vs. phrasing (rejected — doubles latency and cost for no guardrail benefit, since the planner already constrains the question choice); streaming token-by-token response (rejected — the patient needs a complete reply to synthesize speech from, and streaming adds complexity without a latency win given STT/TTS already dominate the budget).

## 3. Fidelity check on the English translation

- **Decision**: After every `turn` call, a regex/number-normalisation check compares `utterance_en` against the original transcript for numbers, durations and drug names; a mismatch marks the turn `low_fidelity` rather than silently trusting the translation.
- **Rationale**: Directly implements Constitution Article VI ("nothing in the summary is made up") at the point of creation, not just at summary time (feature 004). `PREDOC_TECHNICAL_SPEC.md` §5.3.4 specifies this exact check.
- **Alternatives considered**: Trusting the LLM's translation unchecked (rejected — a single hallucinated number in a duration or drug name is exactly the kind of error Article VI exists to catch); a second LLM call to "double check" the first (rejected — non-deterministic and still can't be proven correct; a mechanical check is auditable, an LLM check isn't).

## 4. Unclear-answer retry escalation

- **Decision**: First unclear answer → ask again, simplified. Second → show tap-based options for that question. Third → mark the item "unclear" and move on. This exact three-step escalation is shared with feature 001's doctor-name-matching UX pattern.
- **Rationale**: FR-008 fixes this at exactly 2 retries before giving up, balancing patience against the 5-minute median time budget; tap fallback on the second attempt keeps Article II's "voice alone must be sufficient, but tap is always available" promise intact even when speech recognition is struggling.
- **Alternatives considered**: Unlimited retries (rejected — breaks the time budget in a noisy OPD where some utterances will just never transcribe well); zero retries, straight to "unclear" (rejected — too eager to give up on a recoverable misunderstanding).

## 5. AI evals run against mocked STT text, not real audio

- **Decision**: The `evals/conversations/` and `evals/adversarial/` sets feed pre-transcribed text directly into the `turn` call pipeline (bypassing the real `SpeechProvider`), so they run in CI on every change with no audio fixtures and no flaky speech-recognition variance.
- **Rationale**: `PREDOC_TECHNICAL_SPEC.md` §5.4 specifies this explicitly: "Evals run in CI with mocked STT (text fixtures), so they need no audio and are repeatable." This isolates what this feature's AI guardrails are actually responsible for (extraction, phrasing, guardrail enforcement) from STT accuracy, which is feature 001's/the speech-provider bake-off's concern.
- **Alternatives considered**: Recording real audio for every eval case (rejected — unnecessary flakiness and maintenance cost for testing AI behavior, not speech recognition); running evals only manually before releases (rejected — Constitution Article VIII requires this to gate CI on every change, not just before a release).

## 6. Corrections replace, never silently overwrite

- **Decision**: When a patient corrects an earlier answer, the new finding is stored as a fresh row; the old one is marked `superseded_by` rather than deleted or updated in place.
- **Rationale**: Keeps the full audit trail Article VI requires — a doctor reviewing the full conversation (feature 004) must be able to see what was corrected and why, not just the final value.
- **Alternatives considered**: Overwriting the old finding in place (rejected — destroys the audit trail); ignoring corrections after the fact (rejected — spec.md's edge cases explicitly require corrections to be captured).

## 7. Add `asks_medicine` to `Intents`

- **Decision**: `Intents` gains `asks_medicine: bool` alongside the existing `asks_diagnosis`. When it's true, the reply is the fixed, pre-translated "please ask the doctor about your medicines" line, and the turn's `intents` are stored so feature 004 can show the doctor the question was asked.
- **Rationale**: The spec's edge case requires both behaviours (a fixed reply, and a record the doctor can see). `PREDOC_TECHNICAL_SPEC.md` §5.5 only has `asks_diagnosis`, and the condition-name filter (§5.3.3) won't catch "should I stop my tablet?" because no condition is named. This adds to the system spec without contradicting it; §5.5 should be updated to match.
- **Alternatives considered**: Folding medicine questions into `asks_diagnosis` (rejected: different fixed reply, and the doctor needs to see which kind of question was asked); a keyword filter for drug words (rejected: patients mention their medicines legitimately when answering the safety-minimum question).

## 8. Tap fallback is a per-question escalation and a per-session mode

- **Decision**: Two separate triggers. (a) Per question: the second unclear answer returns `input = voice_or_tap` with `tap_options` built from the question's `answer_type`/`choices`. (b) Per session: if `MediaRecorder`/`getUserMedia` is unavailable or mic permission is denied, the client sets `input_mode = tap` and every prompt comes with tap options, while spoken prompts keep playing. Free-text questions (opening complaint, concern) get a short tap list from the doctor's configured symptom keys, plus "other / skip".
- **Rationale**: Article II says voice alone must be enough and tapping is always a fallback. Both spec edge cases (noisy speech, no speech recognition) need a path that still ends in a token.
- **Alternatives considered**: A typed text box (rejected: assumes literacy and typing, which Article II exists to avoid); ending the intake when there's no mic (rejected: SC-004 completion rate).

## 9. The interview clock starts at `INTERVIEW`, server-side

- **Decision**: `interview_started_at` is stamped on the `DEMOGRAPHICS → INTERVIEW` handoff, and `elapsed = now − interview_started_at`, computed server-side on every turn. Time spent disconnected still counts.
- **Rationale**: FR-018's 5/8-minute budget is for the interview. Counting from feature 001's `started_at` would let a slow consent or doctor-selection step eat into the safety questions. Wall-clock time (rather than "active" time) is what matters in the OPD, because the patient can be called in at any moment.
- **Alternatives considered**: Client-side timer (rejected: can be lost on reload and can't be trusted); pausing the clock while disconnected (rejected: the doctor's queue doesn't pause).

## 10. Resume state lives on the session row; turns are idempotent

- **Decision**: `pending_question_id` and `pending_attempts` are written in the same transaction as each turn's `turn`/`finding` rows. `POST /turns` takes an `Idempotency-Key`. On reconnect, `GET /sessions/{id}` re-issues the pending prompt. Everything else the planner needs (answered questions, symptoms, elapsed time) is derived from `finding` rows and timestamps.
- **Rationale**: FR-012 requires that no progress is lost. A single transaction per turn means a drop either commits the whole turn or none of it, and the idempotency key stops a client retry from creating a duplicate turn.
- **Alternatives considered**: Storing planner state in Redis (rejected: a new dependency for a POC, and an extra place where state can disagree with Postgres); client-held state (rejected: lost when the page reloads).

## 11. Token allocation

- **Decision**: On recap confirm, allocate the next 3-digit token for `(hospital_id, IST date)` inside the confirming transaction, relying on the existing unique index `(hospital_id, token, date(created_at))` from §8.2 and retrying on conflict. Tokens are sequential from `001`, so they also give the desk an arrival order.
- **Rationale**: 999 a day per hospital is far beyond POC volume (NFR-03), and a sequential number is easiest to read aloud and to call out in a queue.
- **Alternatives considered**: Random 3-digit tokens (rejected: collisions become likely past ~40 a day, and they carry no queue order); a Postgres sequence per hospital per day (rejected: needs DDL every day; the unique index plus retry is enough at this scale).
