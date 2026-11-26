// Common screen frame: safety line, the spoken prompt shown as a large caption (prototype §3:
// PreDoc speaks first at every step), a replay button, then the step's controls.
import { type ReactNode, useEffect } from "react";
import { speak, stopSpeaking } from "../services/audio";
import { SafetyBanner } from "./SafetyBanner";

export interface Voice {
  lang: string;
  baseUrl?: string;
}

export function Screen(props: {
  voice: Voice;
  promptId?: string;
  caption: string;
  autoplay?: boolean;
  children?: ReactNode;
}) {
  const { voice, promptId, caption, autoplay = true } = props;
  useEffect(() => {
    if (autoplay) void speak({ ...voice, promptId, text: caption });
    return stopSpeaking;
  }, [voice, promptId, caption, autoplay]);

  return (
    <main className="screen">
      <SafetyBanner lang={voice.lang} />
      <div className="caption-row">
        <p className="caption" data-testid="caption">{caption}</p>
        <button
          className="replay"
          aria-label="Play again"
          onClick={() => void speak({ ...voice, promptId, text: caption })}
        >
          🔊
        </button>
      </div>
      <div className="controls">{props.children}</div>
    </main>
  );
}
