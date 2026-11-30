// The scripted-demo capture control (apps/demo-web only — see useVoiceAnswer.ts's runScripted()):
// one tap plays a convincing "listening → processing → here's what we heard" sequence with no
// real microphone involved, then STOPS and waits for an explicit Confirm or Retry tap — it does
// not auto-commit. Replaces MicButton entirely while a scripted journey is active, so a live demo
// never needs mic permission at all. The idle "Press to answer" button is only ever shown once
// per question: once pressed, it's gone until either Confirm (commits and moves on) or Retry
// (discards the preview and shows "Press to answer" again for the very same question, without
// skipping ahead in the script) is tapped — pressing the same button a second time while it was
// still shown and silently skipping to the next line was the bug this replaced.
import { t } from "../services/prompts";
import type { CapturePhase } from "../services/useVoiceAnswer";
import { BigButton } from "./BigButton";
import { CheckIcon, MicIcon, RefreshIcon } from "./icons";

// A small, unmissable marker that this capture is scripted/simulated, not a real recording —
// shown in every phase so a presenter (or an audience member glancing at the screen) never
// mistakes the demo's predetermined dialogue for a live transcription.
function DemoBadge() {
  return <span className="demo-badge" data-testid="demo-badge" aria-hidden="true">DEMO</span>;
}

export function ScriptedCaptureBox({
  lang,
  phase,
  text,
  busy,
  onStart,
  onConfirm,
  onRetry,
}: {
  lang: string;
  phase: CapturePhase;
  text?: string;
  busy?: boolean;
  onStart: () => void;
  onConfirm: () => void;
  onRetry: () => void;
}) {
  if (phase === "idle") {
    return (
      <button className="mic" onClick={onStart} disabled={busy} data-testid="mic">
        <DemoBadge />
        <MicIcon size={34} />
        <span className="mic-label">{t(lang, "tap_and_speak")}</span>
      </button>
    );
  }
  if (phase === "listening") {
    return (
      <div className="capture-box capture-listening" data-testid="capture-listening">
        <DemoBadge />
        <span className="capture-dots" aria-hidden="true"><i /><i /><i /></span>
        <p>{t(lang, "listening")}</p>
      </div>
    );
  }
  if (phase === "processing") {
    return (
      <div className="capture-box capture-processing" data-testid="capture-processing">
        <DemoBadge />
        <span className="capture-spinner" aria-hidden="true" />
        <p>{t(lang, "processing")}</p>
      </div>
    );
  }
  return (
    <div className="voice-preview" data-testid="capture-done">
      <DemoBadge />
      <p className="voice-preview-label">{t(lang, "we_heard")}</p>
      <p className="voice-preview-text" data-testid="voice-preview-text">{text}</p>
      <div className="yes-no">
        <BigButton tone="yes" disabled={busy} onClick={onConfirm} data-testid="voice-confirm">
          <CheckIcon /> {t(lang, "confirm")}
        </BigButton>
        <BigButton tone="no" disabled={busy} onClick={onRetry} data-testid="voice-retry">
          <RefreshIcon /> {t(lang, "retry")}
        </BigButton>
      </div>
    </div>
  );
}
