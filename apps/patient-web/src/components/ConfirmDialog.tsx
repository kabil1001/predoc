import { BigButton } from "./BigButton";
import { CheckIcon, CrossIcon } from "./icons";
import { t } from "../services/prompts";

export function ConfirmDialog({ lang, onYes, onNo }: { lang: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="yes-no" role="group">
      <BigButton tone="yes" onClick={onYes} data-testid="yes"><CheckIcon /> {t(lang, "yes")}</BigButton>
      <BigButton tone="no" onClick={onNo} data-testid="no"><CrossIcon /> {t(lang, "no")}</BigButton>
    </div>
  );
}
