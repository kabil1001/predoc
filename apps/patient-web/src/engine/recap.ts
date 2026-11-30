// Deterministic template recap — port of the fallback path in
// services/api/app/intake/interview.py's `_recap_text` (the Claude-generated recap is out of
// scope for a no-backend engine; this fallback is what the offline dev stack already used
// whenever Claude was unavailable, so behavior is unchanged for this demo).
import { t } from "../services/prompts";
import { symptomVocabulary } from "./planner";
import type { Finding } from "./types";

export function recapText(lang: string, findings: Finding[]): string {
  const vocab = symptomVocabulary();
  const active = findings.filter((f) => f.superseded_by === null && f.status === "answered");
  const items: string[] = [];
  for (const f of active) {
    const sym = f.fact_key.endsWith(".present") ? f.fact_key.slice(0, -".present".length) : null;
    if (sym && sym in vocab && f.kind === "positive") {
      const dur = active.find((g) => g.fact_key === `${sym}.duration`)?.value;
      const label = t(lang, `sym_${sym}`) !== `sym_${sym}` ? t(lang, `sym_${sym}`) : vocab[sym].label_en;
      items.push(label + (dur ? ` (${dur})` : ""));
    }
  }
  const body = items.length > 0 ? items.join(", ") : "—";
  return `${t(lang, "recap_intro")} ${body}. ${t(lang, "recap_confirm")}`;
}
