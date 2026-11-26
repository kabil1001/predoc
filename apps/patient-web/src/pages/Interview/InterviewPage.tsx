// The voice interview (FR-001–FR-018): PreDoc speaks one question at a time with a caption; the
// patient taps the big mic and answers. Tap options appear only when needed. A red banner stays
// on screen once an urgent alert is raised (FLG-FR-009).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaptionLog, type LogLine } from "../../components/CaptionLog";
import { MicButton } from "../../components/MicButton";
import { SafetyBanner } from "../../components/SafetyBanner";
import { TapOptions } from "../../components/TapOptions";
import type { Voice } from "../../components/Screen";
import { ApiError, api, type InterviewOut, type PromptOut, type SessionRef } from "../../services/apiClient";
import { speak, stopSpeaking } from "../../services/audio";
import { micUsable } from "../../services/capabilities";
import { t } from "../../services/prompts";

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
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [elapsed, setElapsed] = useState(props.initial.elapsed_seconds ?? 0);
  const limit = props.initial.time_limit_seconds ?? 480;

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

  useEffect(() => {
    if (!prompt) return;
    setLog((l) => (l[l.length - 1]?.text === prompt.caption ? l : [...l, { who: "predoc", text: prompt.caption }]));
    void speak({ lang, text: prompt.caption, audioBase64: prompt.audio_base64 });
    return stopSpeaking;
  }, [prompt, lang]);

  const handle = useCallback(
    (out: InterviewOut, said?: string) => {
      if (said) setLog((l) => [...l, { who: "patient", text: said }]);
      if (out.urgent_alert) setUrgent(true);
      if (out.elapsed_seconds !== undefined && out.elapsed_seconds !== null) setElapsed(out.elapsed_seconds);
      if (out.status !== "INTERVIEW") return onStatus(out);
      if (out.prompt) setPrompt(out.prompt);
    },
    [onStatus],
  );

  const run = useCallback(
    async (fn: () => Promise<InterviewOut>, said?: string) => {
      setBusy(true);
      setError(false);
      stopSpeaking();
      try {
        handle(await fn(), said);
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

  const onClip = useCallback(
    (clip: Blob) => void run(() => api.sendVoice(session, clip, prompt?.question_id), "🎤"),
    [run, session, prompt?.question_id],
  );
  const onTap = (value: string) => {
    const label = prompt?.tap_options?.find((o) => o.value === value)?.label;
    void run(() => api.sendTap(session, value, prompt?.question_id), label);
  };

  const progress = useMemo(() => Math.min(1, elapsed / limit), [elapsed, limit]);

  return (
    <main className="screen">
      {urgent ? (
        <div className="urgent-banner" role="alert" data-testid="urgent-banner">
          🚨 {t(lang, "urgent_alert")}
        </div>
      ) : (
        <SafetyBanner lang={lang} />
      )}
      <div className="progress" aria-hidden="true">
        <div style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="caption-row">
        <p className="caption" data-testid="caption">{prompt?.caption ?? "…"}</p>
        <button className="replay" aria-label="Play again" onClick={() => prompt && void speak({ lang, text: prompt.caption, audioBase64: prompt.audio_base64 })}>
          🔊
        </button>
      </div>
      {error && <p className="error" role="status">{t(lang, "something_wrong")}</p>}
      <div className="controls">
        {prompt && <TapOptions prompt={prompt} onTap={onTap} busy={busy} />}
        <MicButton lang={lang} onClip={onClip} busy={busy} />
      </div>
      <CaptionLog lines={log} />
    </main>
  );
}
