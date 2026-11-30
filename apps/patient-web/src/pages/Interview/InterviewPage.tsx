// The voice interview (FR-001–FR-018): one question per screen. A spoken answer is transcribed
// and shown for confirmation before anything is saved (Confirm commits it; Retry discards the
// clip and nothing happened). Patients can step Back through already-answered questions to
// review what was captured (read-only — changing an earlier answer still goes through the one
// correction cycle at Recap) and Forward back to the live question. Tap answers are unambiguous
// and commit immediately, same as before.
import { useCallback, useEffect, useRef, useState } from "react";
import { MicButton } from "../../components/MicButton";
import { ScriptedCaptureBox } from "../../components/ScriptedCaptureBox";
import { Screen, type Voice } from "../../components/Screen";
import { TapOptions } from "../../components/TapOptions";
import { VoicePreviewCard } from "../../components/VoicePreview";
import { ChevronLeftIcon, ChevronRightIcon } from "../../components/icons";
import { ApiError, api, type InterviewOut, type PromptOut, type SessionRef } from "../../services/apiClient";
import { t } from "../../services/prompts";
import { micUsable } from "../../services/capabilities";
import { buildHistoryFromTranscript, type QA } from "../../services/transcript";
import { useScriptedDemo } from "../../services/ScriptedDemoContext";
import { useVoiceAnswer } from "../../services/useVoiceAnswer";

export function InterviewPage(props: {
  voice: Voice;
  session: SessionRef;
  initial: InterviewOut;
  onStatus: (out: InterviewOut) => void;
  onRefresh: () => void;
}) {
  const { voice, session, onStatus, onRefresh } = props;
  const lang = voice.lang;
  const [prompt, setPrompt] = useState<PromptOut | null>(props.initial.prompt ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [history, setHistory] = useState<QA[]>([]);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const scripted = useScriptedDemo();

  const va = useVoiceAnswer<InterviewOut>({
    session,
    stepKey: prompt?.question_id ?? null,
    lang,
    commit: (clip) => api.sendVoice(session, clip, prompt?.question_id),
  });

  // Defensive safety net (not the known fix for any one root cause, but structurally rules out
  // the whole class of bug): tag which question a capture was started for, at the exact moment
  // the button is pressed — that's always correct in that instant. If the prompt has since moved
  // on to a different question by the time a capture is sitting there waiting for Confirm/Retry,
  // discard it rather than ever show (or let the patient confirm) an answer against the wrong
  // caption. See the 2026-11-29 plan for why this is additive rather than a single pinpointed fix.
  const capturedForId = useRef<string | null>(null);
  const previewIsStale = va.phase !== "idle" && capturedForId.current !== (prompt?.question_id ?? null);
  useEffect(() => {
    if (previewIsStale) {
      console.warn("InterviewPage: discarding a captured answer that no longer matches the current question");
      va.retry();
    }
  }, [previewIsStale, va]);

  // Seed history from the persisted transcript on mount — a reload mid-interview must not lose
  // the ability to review what's already been answered (this app's screens always resume from
  // server state, never from client memory alone).
  useEffect(() => {
    void api.transcript(session).then((out) => setHistory(buildHistoryFromTranscript(out.turns)));
  }, [session]);

  // No usable microphone → tap mode for the rest of the session (research.md §8). Once per mount.
  const checkedMic = useRef(false);
  useEffect(() => {
    if (checkedMic.current) return;
    checkedMic.current = true;
    void (async () => {
      if (!(await micUsable())) {
        const out = await api.useTapMode(session);
        if (out.prompt) setPrompt(out.prompt);
      }
    })();
  }, [session]);

  const handle = useCallback(
    (out: InterviewOut) => {
      if (out.status !== "INTERVIEW") return onStatus(out);
      if (out.prompt) setPrompt(out.prompt);
    },
    [onStatus],
  );

  const submitAndAdvance = useCallback(
    async (fn: () => Promise<InterviewOut | null>, questionCaption: string, questionId: string, answerText: string) => {
      setBusy(true);
      setError(false);
      try {
        const out = await fn();
        if (!out) return;
        setHistory((h) => [...h, { questionId, caption: questionCaption, answerText }]);
        handle(out);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          onRefresh(); // the session moved on (e.g. abandoned): re-route from the server's state
        } else {
          setError(true);
        }
      } finally {
        setBusy(false);
      }
    },
    [handle, onRefresh],
  );

  const onTap = (value: string) => {
    if (!prompt) return;
    const label = prompt.tap_options?.find((o) => o.value === value)?.label ?? value;
    void submitAndAdvance(() => api.sendTap(session, value, prompt.question_id), prompt.caption, prompt.question_id ?? "", label);
  };

  // Shared by the real voice-preview card and the scripted capture box: both stop at a
  // "here's what we heard" preview and wait for this explicit tap before anything is committed.
  const onVoiceConfirm = () => {
    if (!prompt || !va.preview) return;
    void submitAndAdvance(() => va.confirm(), prompt.caption, prompt.question_id ?? "", va.preview.text);
  };

  const onScriptedStart = () => {
    capturedForId.current = prompt?.question_id ?? null;
    void va.runScripted();
  };

  const onClipTagged = (clip: Blob) => {
    capturedForId.current = prompt?.question_id ?? null;
    void va.onClip(clip);
  };

  const goBack = () => setReviewIndex((i) => (i === null ? Math.max(0, history.length - 1) : Math.max(0, i - 1)));
  const goForward = () => setReviewIndex((i) => (i === null || i >= history.length - 1 ? null : i + 1));

  const reviewing = reviewIndex !== null;
  const viewed = reviewIndex !== null ? history[reviewIndex] : null;

  // The patient may switch language mid-interview, and an answer given before the switch was
  // recorded in the old language — showing it under a freshly-translated question would put two
  // languages on one screen. In the scripted demo the same answer exists in every language, so
  // look it up again for the language that is on screen now. (`occurrence` because one question
  // can be answered twice: the guardrail deflection and then the real answer.) The real app has no
  // such twin to re-render from, so it keeps showing exactly what was said.
  const occurrence = reviewIndex === null ? 0
    : history.slice(0, reviewIndex).filter((h) => h.questionId === history[reviewIndex].questionId).length;
  const reviewAnswer = viewed
    ? (scripted?.lineAt(viewed.questionId, occurrence, lang) ?? viewed.answerText)
    : "";

  return (
    <Screen
      voice={voice}
      session={session}
      promptId={reviewing ? `review-${reviewIndex}` : (prompt?.question_id ?? undefined)}
      caption={reviewing ? (viewed?.caption ?? "") : (prompt?.caption ?? "…")}
      audioBase64={reviewing ? null : prompt?.audio_base64}
      progress={reviewing ? undefined : questionProgress(prompt)}
    >
      {error && <p className="error" role="status">{t(lang, "something_wrong")}</p>}

      {reviewing ? (
        <div className="qa-review" data-testid="qa-review">
          <p className="qa-review-note">{t(lang, "reviewing_answer")}</p>
          <p className="qa-review-answer" data-testid="qa-review-answer">{reviewAnswer}</p>
        </div>
      ) : previewIsStale ? null : va.scripted ? (
        <ScriptedCaptureBox
          lang={lang}
          phase={va.phase}
          text={va.preview?.text}
          busy={busy || va.busy}
          onStart={onScriptedStart}
          onConfirm={onVoiceConfirm}
          onRetry={va.retry}
        />
      ) : va.preview ? (
        <VoicePreviewCard lang={lang} text={va.preview.text} busy={busy || va.busy} onConfirm={onVoiceConfirm} onRetry={va.retry} />
      ) : (
        <>
          {prompt && <TapOptions prompt={prompt} onTap={onTap} busy={busy} />}
          <MicButton lang={lang} onClip={onClipTagged} busy={busy || va.busy} />
        </>
      )}

      <div className="qa-nav">
        <button
          className="qa-nav-arrow"
          disabled={!reviewing && history.length === 0}
          onClick={goBack}
          aria-label={t(lang, "nav_back")}
          data-testid="qa-back"
        >
          <ChevronLeftIcon />
        </button>
        <span className="qa-nav-step">
          {reviewing
            ? `${(reviewIndex ?? 0) + 1} / ${history.length}`
            : `${prompt?.question_number ?? 1} / ${prompt?.question_total ?? 1}`}
        </span>
        <button
          className="qa-nav-arrow"
          disabled={!reviewing}
          onClick={goForward}
          aria-label={t(lang, "nav_next")}
          data-testid="qa-forward"
        >
          <ChevronRightIcon />
        </button>
      </div>
    </Screen>
  );
}

/** The bar tracks the question counter underneath it, not the clock.
 *
 * It used to fill with elapsed time against the 8-minute limit, which meant the two progress
 * indicators on the same screen disagreed: the counter could read "9 / 11" while the bar sat
 * near empty because the patient had answered quickly. A patient reads the bar as "how much of
 * this is left", and what is left is questions. The time limit still exists — the planner
 * enforces it (planner.ts TIME_LIMIT_S) — it just is not what this bar is about. */
function questionProgress(prompt: PromptOut | null): number | undefined {
  if (!prompt?.question_total) return undefined;
  return Math.min(1, prompt.question_number / prompt.question_total);
}
