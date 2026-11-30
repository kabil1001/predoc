// Common screen frame: a persistent language switcher, the prompt shown as a large caption, a
// "listen" button that plays it as speech on demand (FR-002: silent by default — every prompt
// relies on this button rather than auto-playing), then the step's controls. Neither the
// always-on generic "tell staff now if unwell" line nor the red urgent-alert banner is shown —
// both were removed by request as out of scope for this POC. The engine still latches the red
// flag (DemoSession.urgentRaised / InterviewOut.urgent_alert); nothing renders it.
import { type ReactNode, useEffect, useState } from "react";
import { speak, stopSpeaking } from "../services/audio";
import { t } from "../services/prompts";
import type { SessionRef } from "../services/apiClient";
import { SpeakerIcon } from "./icons";
import { LanguageSwitcher } from "./LanguageSwitcher";

export interface Voice {
  lang: string;
  baseUrl?: string;
}

export function Screen(props: {
  voice: Voice;
  promptId?: string;
  caption: string;
  autoplay?: boolean;
  audioBase64?: string | null;
  /** 0–1: renders the thin interview time-remaining bar when given. */
  progress?: number;
  /** When given, renders a persistent language switcher — every page that has a session. */
  session?: SessionRef;
  children?: ReactNode;
}) {
  const { voice, promptId, caption, autoplay = false, audioBase64 } = props;
  const [speaking, setSpeaking] = useState(false);

  const play = async (): Promise<void> => {
    setSpeaking(true);
    try {
      await speak({ ...voice, promptId, text: caption, audioBase64 });
    } finally {
      setSpeaking(false);
    }
  };

  useEffect(() => {
    if (autoplay) void play();
    return stopSpeaking;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice, promptId, caption, autoplay, audioBase64]);

  return (
    <main className="screen">
      {props.session && <LanguageSwitcher session={props.session} current={voice.lang} />}
      {props.progress !== undefined && (
        <div className="progress" aria-hidden="true">
          <div style={{ width: `${props.progress * 100}%` }} />
        </div>
      )}
      <div className={`caption-row ${speaking ? "speaking" : ""}`}>
        <p className="caption" data-testid="caption" data-question-id={promptId}>{caption}</p>
        <button className="replay" onClick={() => void play()} data-testid="listen">
          <SpeakerIcon /> {t(voice.lang, "listen")}
        </button>
      </div>
      <div className="controls">{props.children}</div>
    </main>
  );
}
