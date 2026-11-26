# Research: QR Entry, Consent & Doctor Selection

**Feature**: 001-qr-entry-consent | **Date**: 2026-11-20

No `[NEEDS CLARIFICATION]` markers remained in `spec.md` or in the Technical Context of `plan.md` — `PREDOC_TECHNICAL_SPEC.md` had already resolved every open question for this feature. This document records the decisions this feature relies on and why, so they don't need to be re-derived at implementation time.

## 1. Language identification at the start of a session

- **Decision**: Use a dedicated `SpeechProvider.transcribe()` call's `detected_lang` field on the patient's first utterance (Sarvam AI primary, AWS Transcribe as the fallback adapter), rather than a separate language-ID model.
- **Rationale**: Sarvam AI supports all 11 POC languages including code-mixed speech and is India-hosted; reusing the transcription call's own language detection avoids a second round-trip and a second vendor dependency. `PREDOC_TECHNICAL_SPEC.md` §6.3 already specifies this.
- **Alternatives considered**: A standalone language-ID model (rejected — extra latency and cost for no accuracy gain over the STT call's own detection); defaulting to the hospital's local language and only correcting on explicit request (rejected — Article III requires detecting the patient's actual language from the first sentence, not assuming it).

## 2. Confidence threshold and fallback for language detection

- **Decision**: When detection confidence is low or two candidate languages are close (e.g. two related languages), ask the patient to choose between the top two by voice, and always show a manual 11-tile picker regardless of confidence.
- **Rationale**: Directly required by FR-002 (ENT-FR-002); a manual picker is a zero-risk fallback that costs nothing when detection is confident and saves the session when it isn't.
- **Alternatives considered**: Picker-only with no auto-detect (rejected — adds a mandatory extra step for the common case where detection is confident); auto-detect with no manual override (rejected — no recovery path for a wrong guess).

## 3. Doctor-name voice matching

- **Decision**: Transcribe the spoken name, transliterate to Latin script (`indic-transliteration`), normalise (strip "doctor"/"dr"/honorifics), then fuzzy-match (`rapidfuzz`) against active, visible doctors' names, returning the top 3 candidates for confirmation.
- **Rationale**: Deterministic, cheap, and needs no LLM call — appropriate for a scripted, non-AI step (per the Constitution Check's Article VI note: nothing here is generated text that could be made up). `PREDOC_TECHNICAL_SPEC.md` §6.4 specifies this exact pipeline.
- **Alternatives considered**: An LLM call to interpret the spoken name (rejected — adds latency and an unauditable step for a problem plain fuzzy matching already solves well); exact-match only (rejected — patients commonly mispronounce or vary doctor names, per the spec's edge cases).

## 4. Consent capture and microphone permission timing

- **Decision**: Consent is captured by tap, or by a one-off voice clip captured via a transient, narrowly-scoped recognition call that does not require full microphone permission or store continuous audio; full microphone access (for the interview in feature 002) is requested only after consent is given.
- **Rationale**: Directly required by Constitution Article IV and FR-004/FR-005. `PREDOC_TECHNICAL_SPEC.md` §1 (Article IV row) confirms this exact mechanism: "voice consent is captured as a one-off clip and stored with the consent record."
- **Alternatives considered**: Requesting microphone permission up front, before consent (rejected outright — violates Article IV); tap-only consent, no voice option (rejected — violates Article II, voice-first).

## 5. Session expiry

- **Decision**: A session expires at midnight in the hospital's local time zone (IST) on the day it started; an expired link tells the patient to scan again rather than resuming.
- **Rationale**: FR-009 (ENT-FR-009) and Decision Q6 in `PREDOC_DEVELOPMENT_OBJECTIVE.md` §16 already settled this — a simple, predictable boundary that matches how a single day's OPD queue works.
- **Alternatives considered**: A rolling time-to-live (e.g. 24 hours from creation) (rejected — would let a session span two calendar days in a way the source spec explicitly ruled out); no expiry at all (rejected — stale sessions would otherwise accumulate and confuse the doctor's "today" list in feature 004).

## 6. Spoken number parsing for age

- **Decision**: Convert spoken numbers and relative ages (e.g. "five months old") to a structured age value using the language-appropriate number-word patterns documented in `PREDOC_PROTOTYPE_BUILDER_PROMPT.md` §3 Step 5, accepting English numerals mixed into any language.
- **Rationale**: Patients commonly give age in words, sometimes in months for infants, sometimes in English numerals even mid-sentence in another language; FR-008 requires capturing this reliably by voice.
- **Alternatives considered**: Numeric keypad only (kept only as the fallback, per Constitution Article II — voice must be the primary path, not the only path).
