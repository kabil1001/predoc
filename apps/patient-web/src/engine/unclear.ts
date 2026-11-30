// Unclear-answer escalation and tap options — 1:1 port of services/api/app/intake/unclear.py.
// Attempt 1 unclear -> ask again, simply. Attempt 2 -> also offer tap options. Attempt 3 ->
// record the item as `unclear` and move on. A session in tap mode always gets options.
import { t } from "../services/prompts";
import { symptomVocabulary } from "./planner";
import type { FindingUpdate, QInstance, TapOption } from "./types";

export const LOW_STT_CONFIDENCE = 0.5;
const DURATION_PRESETS: [string, string][] = [
  ["dur_today", "0 day"], ["dur_1_3_days", "1-3 days"], ["dur_4_7_days", "4-7 days"],
  ["dur_1_4_weeks", "1-4 weeks"], ["dur_over_month", ">1 month"],
];

export function tapOptions(q: QInstance | null, lang: string): TapOption[] {
  const dontKnow: TapOption = { value: "dont_know", label: t(lang, "dont_know_answer") };
  if (q === null) return [{ value: "skip", label: t(lang, "skip") }];
  const at = q.question.answer_type;
  const fact = q.fact_key;
  if (fact === "chief_complaint") {
    const vocab = symptomVocabulary();
    const syms = Object.keys(vocab).sort((a, b) => vocab[a].priority - vocab[b].priority);
    return [...syms.map((k) => ({ value: `symptom:${k}`, label: t(lang, `sym_${k}`) })),
      { value: "other", label: t(lang, "other_symptom") }];
  }
  if (fact === "concern") return [{ value: "skip", label: t(lang, "skip") }];
  if (at === "duration") {
    return [...DURATION_PRESETS.map(([k, v]) => ({ value: `duration:${v}`, label: t(lang, k) })), dontKnow];
  }
  if (at === "scale_0_10") {
    return [...Array.from({ length: 11 }, (_, i) => ({ value: `scale:${i}`, label: String(i) })), dontKnow];
  }
  if (at === "choice" && Array.isArray(q.question.choices)) {
    return [...q.question.choices.map((c) => ({ value: `choice:${c}`, label: String(c) })), dontKnow];
  }
  return [{ value: "yes", label: t(lang, "yes") }, { value: "no", label: t(lang, "no") }, dontKnow];
}

export function tapToUpdate(q: QInstance, value: string): FindingUpdate | null {
  if (value === "dont_know" || value === "skip") {
    return { fact_key: q.fact_key, kind: "background", value: null, value_text_en: "don't know", status: "not_answered" };
  }
  if (value.startsWith("symptom:")) {
    const key = value.slice("symptom:".length);
    const meta = symptomVocabulary()[key];
    if (!meta) return null;
    return { fact_key: `${key}.present`, kind: "positive", value: true, value_text_en: meta.label_en, status: "answered" };
  }
  if (value === "other") {
    return {
      fact_key: "chief_complaint", kind: "background", value: "other (tapped)",
      value_text_en: "other problem (chosen by tap; no detail)", status: "answered",
    };
  }
  if (value.startsWith("duration:")) {
    const d = value.slice("duration:".length);
    return { fact_key: q.fact_key, kind: "symptom_detail", value: d, value_text_en: d, status: "answered" };
  }
  if (value.startsWith("scale:")) {
    const n = parseInt(value.slice("scale:".length), 10);
    return { fact_key: q.fact_key, kind: "symptom_detail", value: n, value_text_en: `${n}/10`, status: "answered" };
  }
  if (value.startsWith("choice:")) {
    const c = value.slice("choice:".length);
    return { fact_key: q.fact_key, kind: "background", value: c, value_text_en: c, status: "answered" };
  }
  if (value === "yes" || value === "no") {
    const yes = value === "yes";
    return {
      fact_key: q.fact_key, kind: yes ? "positive" : "negative", value: yes,
      value_text_en: (yes ? "yes" : "no") + ` — ${q.question.text.en ?? ""}`, status: "answered",
    };
  }
  return null;
}
