// Tap answers, offered on the 2nd unclear attempt (FR-008) or always in tap mode.
import type { PromptOut } from "../services/apiClient";
import { BigButton } from "./BigButton";

export function TapOptions({ prompt, onTap, busy }: { prompt: PromptOut; onTap: (value: string) => void; busy?: boolean }) {
  if (prompt.input !== "voice_or_tap" || !prompt.tap_options?.length) return null;
  const many = prompt.tap_options.length > 6;
  return (
    <div className={many ? "grid-3" : "grid-2"} data-testid="tap-options">
      {prompt.tap_options.map((o) => (
        <BigButton key={o.value} onClick={() => onTap(o.value)} disabled={busy} data-testid={`tap-${o.value}`}>
          {o.label}
        </BigButton>
      ))}
    </div>
  );
}
