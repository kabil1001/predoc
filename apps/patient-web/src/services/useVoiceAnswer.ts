// Shared "hear what was captured before it counts" flow, used everywhere a mic answer needs
// confirmation (DoctorPicker's voice match, Demographics' name/age/sex, the interview's
// questions). Nothing is committed until confirm() runs.
//
// Two modes:
//  - Real (no scripted demo active): record → preview what was transcribed → Confirm or Retry.
//  - Scripted demo (apps/demo-web only, see ScriptedDemoContext.tsx): runScripted() plays a
//    one-tap "listening… → processing… → here's what we heard" sequence with no real
//    microphone involved at all, then waits for Confirm to commit the predetermined line —
//    seamless and repeatable for a live demo, since nothing depends on what's actually said or on
//    mic permission being granted.
//
// In scripted mode the caller must say *which step* is being answered (`stepKey`) and *which
// language* is active (`lang`). Both are required rather than inferred: the step is what stops a
// stray tap on one screen from consuming a line meant for another, and passing the language in
// from the caller's `voice.lang` is what guarantees the answer on screen is in the same language
// as the question above it — the scripted demo deliberately keeps no language state of its own.
import { useCallback, useRef, useState } from "react";
import { useScriptedDemo } from "./ScriptedDemoContext";
import { api, type SessionRef } from "./apiClient";

export interface VoicePreview {
  text: string;
  confidence: number;
}

export type CapturePhase = "idle" | "listening" | "processing" | "captured";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Roughly how long it'd take to actually say this, so a one-word answer doesn't sit through
 * the same pause as a full sentence — clamped to stay snappy at either extreme. */
function listeningDurationFor(text: string): number {
  return Math.min(2600, Math.max(500, text.length * 50));
}

export function useVoiceAnswer<T>(opts: {
  session: SessionRef;
  commit: (clip: Blob) => Promise<T>;
  /** Which moment in the journey this capture answers — see ScriptedDemoContext.tsx. Only used
   * in the scripted demo; null means "no scripted line applies here". */
  stepKey?: string | null;
  /** The language currently on screen (`voice.lang`). The scripted line is served in exactly
   * this language or not at all. */
  lang?: string;
}) {
  const scripted = useScriptedDemo();
  const stepKey = opts.stepKey ?? null;
  const lang = opts.lang ?? "en";
  const scriptedLine = scripted && stepKey ? scripted.lineFor(stepKey, lang) : null;
  const [preview, setPreview] = useState<VoicePreview | null>(null);
  const [clip, setClip] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<CapturePhase>("idle");
  // `busy` state only disables the capture button from the *next* render on — a fast double-tap
  // (or a double-click) can fire a second runScripted()/confirm() before that happens, silently
  // consuming two script lines for one logical tap. This ref is set synchronously, so the second
  // call is a no-op regardless of render timing.
  const runningRef = useRef(false);

  const onClip = useCallback(
    async (recorded: Blob) => {
      setBusy(true);
      try {
        const out = await api.previewVoice(opts.session, recorded);
        setPreview({ text: out.text, confidence: out.confidence });
        setClip(recorded);
      } finally {
        setBusy(false);
      }
    },
    [opts.session],
  );

  const retry = useCallback(() => {
    setPreview(null);
    setClip(null);
    setPhase("idle");
  }, []);

  const confirm = useCallback(async () => {
    if (runningRef.current) return null;
    if (!clip && scriptedLine === null) return null;
    runningRef.current = true;
    setBusy(true);
    try {
      const toSend = (scripted && stepKey ? scripted.consume(stepKey, lang) : null) ?? clip;
      if (!toSend) return null;
      const result = await opts.commit(toSend);
      setPreview(null);
      setClip(null);
      setPhase("idle");
      return result;
    } finally {
      setBusy(false);
      runningRef.current = false;
    }
  }, [clip, scripted, scriptedLine, stepKey, lang, opts]);

  /** One tap plays the fake-but-convincing "listening… → processing…" sequence, then stops at
   * "captured" and waits for an explicit Confirm or Retry — it does NOT auto-commit. Nothing is
   * consumed from the script queue yet at that point (consume() only happens inside confirm()),
   * so Retry safely re-shows the same still-pending line rather than skipping ahead. No-op if no
   * scripted journey is active. */
  const runScripted = useCallback(async () => {
    if (runningRef.current || scriptedLine === null) return null;
    runningRef.current = true;
    try {
      setPhase("listening");
      await sleep(listeningDurationFor(scriptedLine));
      setPhase("processing");
      await sleep(500);
      setPreview({ text: scriptedLine, confidence: 0.95 });
      setPhase("captured");
      return null;
    } finally {
      runningRef.current = false;
    }
  }, [scriptedLine]);

  return { onClip, preview, busy, confirm, retry, scripted: Boolean(scripted), phase, runScripted };
}
