// FR-011: every patient-facing screen carries the "tell staff now if very unwell" line.
import { t } from "../services/prompts";

export function SafetyBanner({ lang }: { lang: string }) {
  return (
    <div className="safety-banner" role="note" data-testid="safety-banner">
      <span aria-hidden="true">⚠️</span> {t(lang, "safety_line")}
    </div>
  );
}
