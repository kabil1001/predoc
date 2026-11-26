// The big round mic (prototype §3): tap to talk; pulses with a live sound-level ring while
// recording. Only rendered on screens after consent, so no mic permission is requested earlier.
import { useRecorder } from "../services/useRecorder";
import { t } from "../services/prompts";

export function MicButton({ lang, onClip, busy }: { lang: string; onClip: (clip: Blob) => void; busy?: boolean }) {
  const rec = useRecorder(onClip);
  if (rec.state === "unsupported" || rec.state === "denied") return null; // tap controls remain
  const recording = rec.state === "recording";
  return (
    <button
      className={`mic ${recording ? "recording" : ""}`}
      style={{ boxShadow: recording ? `0 0 0 ${8 + rec.level * 28}px rgba(15,110,92,0.25)` : undefined }}
      onClick={() => (recording ? rec.stop() : void rec.start())}
      disabled={busy}
      aria-label={t(lang, "tap_and_speak")}
      data-testid="mic"
    >
      <span aria-hidden="true">🎤</span>
      <span className="mic-label">{recording ? t(lang, "listening") : t(lang, "tap_and_speak")}</span>
    </button>
  );
}
