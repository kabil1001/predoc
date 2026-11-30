import { t } from "../services/prompts";
import { BigButton } from "./BigButton";
import { CheckIcon, RefreshIcon } from "./icons";

export function VoicePreviewCard({
  lang,
  text,
  busy,
  onConfirm,
  onRetry,
}: {
  lang: string;
  text: string;
  busy?: boolean;
  onConfirm: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="voice-preview" data-testid="voice-preview">
      <p className="voice-preview-label">{t(lang, "we_heard")}</p>
      <p className="voice-preview-text" data-testid="voice-preview-text">{text || t(lang, "nothing_heard")}</p>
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
