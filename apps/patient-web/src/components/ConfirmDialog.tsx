import { BigButton } from "./BigButton";
import { t } from "../services/prompts";

export function ConfirmDialog({ lang, onYes, onNo }: { lang: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="yes-no" role="group">
      <BigButton tone="yes" onClick={onYes} data-testid="yes">✅ {t(lang, "yes")}</BigButton>
      <BigButton tone="no" onClick={onNo} data-testid="no">✖ {t(lang, "no")}</BigButton>
    </div>
  );
}
