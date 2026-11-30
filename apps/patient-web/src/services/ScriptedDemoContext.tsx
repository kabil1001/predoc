// Inert everywhere except when something explicitly wraps <App/> in <ScriptedDemoProvider>
// (only apps/demo-web does this, for one scripted live-demo journey). useScriptedDemo() returns
// null outside such a wrapper, so the real app — standalone dev, or any real deployment — is
// completely unaffected by this file's existence.
//
// consume() builds a Blob shaped exactly like engine/fakeSpeech.ts's decodeClip() expects
// ({text, lang, confidence, text_en}), the same trick tests/e2e/helpers.ts's scriptSpeech()
// already proves works end-to-end.
//
// ## Why answers are keyed by step, and language is a parameter
//
// The previous design stored one flat array per language and walked it with a single shared
// counter, plus its *own* copy of "which language is active". Both of those were bugs waiting to
// happen, and both fired:
//
//   * The private language state silently diverged from the session language — tapping a tile with
//     no script for it was a no-op, so the UI switched to Tamil while answers kept coming from the
//     Hindi array. There is now no second language variable at all: the caller passes the one
//     language the rest of the app already uses (`voice.lang`), at retrieval time.
//   * A shared positional counter meant any stray tap anywhere consumed "the next line", which
//     then landed under an unrelated later question. Lookup is now by *step* — a question can only
//     ever receive a line written for that question, so a stray tap cannot shift anything.
//
// A step may legitimately have more than one line (the guardrail deflection answers q02 twice:
// "is it serious?" first, then the real duration), so lines are held in order per step and a
// per-step counter says how many have been used.
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { OfferedLang } from "./prompts";

export interface ScriptStep {
  /** Which moment in the journey this answers — stable, never positional. Doctor pick, a
   * demographics field, or a question id from the question set. */
  step: string;
  /** What the patient "says", per offered language. Every offered language must be present —
   * `ScriptedDemoApi` never falls back to another language, so a gap here would simply mean no
   * scripted line rather than a mismatched one. */
  text: Record<OfferedLang, string>;
  /** Presenter note (English), also used as the doctor-facing translation of this line. */
  gloss?: string;
  /** English twin of `text`, so the clinician's summary reads cleanly whatever the patient spoke. */
  text_en?: string;
}

export interface ScriptedDemoApi {
  /** The line this step would use next, in `lang` — a peek, consumes nothing. Null when this
   * step has no (more) scripted lines, or no line in this language. */
  lineFor(step: string, lang: string): string | null;
  /** Marks this step's next line used and returns it as a JSON-shim Blob, or null if there is
   * none (callers fall back to the real recorded clip in that case). */
  consume(step: string, lang: string): Blob | null;
  /** The nth (0-based) line written for this step, in `lang` — a pure lookup with no state, used
   * to re-render already-answered questions after a mid-interview language switch so a question
   * and its answer are never shown in two different languages. */
  lineAt(step: string, occurrence: number, lang: string): string | null;
  total: number;
}

const ScriptedDemoCtx = createContext<ScriptedDemoApi | null>(null);

export function useScriptedDemo(): ScriptedDemoApi | null {
  return useContext(ScriptedDemoCtx);
}

/** Per-step "lines already used" counters survive the full page reload that LanguageSwitcher does
 * when the patient changes language mid-interview. Keyed by pathname, which is /s/{sessionId}
 * during a session, so starting a fresh demo starts fresh counters without any plumbing. */
function storageKey(): string {
  return `predoc-demo-used:${typeof window === "undefined" ? "" : window.location.pathname}`;
}

function loadUsed(): Record<string, number> {
  try {
    const raw = sessionStorage.getItem(storageKey());
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {}; // private mode, blocked storage: the demo still works, it just can't survive a reload
  }
}

function saveUsed(used: Record<string, number>): void {
  try {
    sessionStorage.setItem(storageKey(), JSON.stringify(used));
  } catch {
    /* ignore — see loadUsed() */
  }
}

export function ScriptedDemoProvider({ steps, children }: { steps: ScriptStep[]; children: ReactNode }) {
  const [used, setUsed] = useState<Record<string, number>>(loadUsed);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

  const api = useMemo<ScriptedDemoApi>(() => {
    const linesFor = (step: string): ScriptStep[] => stepsRef.current.filter((s) => s.step === step);
    const textIn = (entry: ScriptStep | undefined, lang: string): string | null =>
      entry?.text[lang as OfferedLang] ?? null;

    return {
      lineAt: (step, occurrence, lang) => textIn(linesFor(step)[occurrence], lang),
      lineFor: (step, lang) => textIn(linesFor(step)[used[step] ?? 0], lang),
      consume(step, lang) {
        const entry = linesFor(step)[used[step] ?? 0];
        const text = textIn(entry, lang);
        if (!entry || text === null) return null;
        setUsed((u) => {
          const next = { ...u, [step]: (u[step] ?? 0) + 1 };
          saveUsed(next);
          return next;
        });
        return new Blob(
          [JSON.stringify({ text, lang, confidence: 0.95, text_en: entry.text_en ?? entry.text.en })],
          { type: "application/json" },
        );
      },
      total: stepsRef.current.length,
    };
  }, [used]);

  return <ScriptedDemoCtx.Provider value={api}>{children}</ScriptedDemoCtx.Provider>;
}
