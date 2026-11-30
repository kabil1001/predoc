// Interview planner — 1:1 port of services/api/app/intake/planner.py. Deterministic: from the
// doctor's published question set, the findings so far, elapsed time and the patient's age/sex,
// computes which questions may be asked next.
import factKeysData from "./data/fact-keys.json";
import type { FindingView, LoadedSet, Plan, QInstance, QuestionDef } from "./types";
import { isTemplate } from "./types";

export const TIME_LIMIT_S = 480;
export const MAX_DETAILED_SYMPTOMS = 3;
export const MAX_ALLOWED = 5;
const COVERED_STATUSES = new Set(["answered", "unclear", "not_answered"]);

interface SymptomMeta {
  priority: number;
  label_en: string;
  keywords: string[];
}

export function symptomVocabulary(): Record<string, SymptomMeta> {
  return (factKeysData as { symptoms: Record<string, SymptomMeta> }).symptoms;
}

export function presentSymptoms(findings: FindingView[]): string[] {
  const vocab = symptomVocabulary();
  const found: string[] = [];
  for (const f of findings) {
    if (f.fact_key.endsWith(".present") && f.status === "answered" && f.kind === "positive" && f.value !== false && f.value !== null) {
      const sym = f.fact_key.slice(0, -".present".length);
      if (sym in vocab && !found.includes(sym)) found.push(sym);
    }
  }
  return found.sort((a, b) => vocab[a].priority - vocab[b].priority);
}

function conditionOk(q: QuestionDef, age: number | null, sex: string | null): boolean {
  const c = q.condition ?? {};
  if (c.sex !== undefined && sex !== null && sex !== c.sex) return false;
  if (age !== null) {
    if (c.age_min !== undefined && age < c.age_min) return false;
    if (c.age_max !== undefined && age > c.age_max) return false;
  }
  return true;
}

export interface PlannerInput {
  qset: LoadedSet;
  findings: FindingView[];
  elapsedS: number;
  age: number | null;
  sex: string | null;
}

export function findInPlan(p: Plan, instanceId: string): QInstance | null {
  return [...p.all_remaining, ...p.not_reached].find((q) => q.id === instanceId) ?? null;
}

export function planDefault(p: Plan): QInstance | null {
  return p.allowed[0] ?? null;
}

export function plan(inp: PlannerInput): Plan {
  const covered = new Set(inp.findings.filter((f) => COVERED_STATUSES.has(f.status)).map((f) => f.fact_key));
  const symptoms = presentSymptoms(inp.findings);
  const detailed = symptoms.slice(0, MAX_DETAILED_SYMPTOMS);
  const qs = inp.qset.questions.filter((q) => conditionOk(q, inp.age, inp.sex));
  const byGroup = (g: string): QuestionDef[] =>
    qs.filter((q) => q.group === g).sort((a, b) => {
      const la = a.locked ? 0 : 1, lb = b.locked ? 0 : 1;
      if (la !== lb) return la - lb;
      return a.priority - b.priority;
    });

  const ordered: QInstance[] = [];
  const seenFacts = new Set<string>();

  function add(q: QuestionDef, band: string, symptom: string | null = null): void {
    const fact = symptom ? q.fact_key.replace("{symptom}", symptom) : q.fact_key;
    if (covered.has(fact) || seenFacts.has(fact)) return;
    if (q.group === "opening" && symptoms.length > 0) return; // a reported symptom answers "what brings you here"
    seenFacts.add(fact);
    const iid = isTemplate(q) && symptom ? `${q.key}:${symptom}` : q.key;
    ordered.push({ id: iid, question: q, fact_key: fact, symptom, band });
  }

  for (const q of byGroup("opening")) add(q, "opening");
  for (const sym of detailed) {
    for (const q of byGroup("symptom_followup")) {
      if (isTemplate(q)) add(q, "main_symptom", sym);
      else if (q.symptom_keys?.includes(sym)) add(q, "main_symptom");
    }
  }
  for (const sym of detailed) {
    for (const q of byGroup("related_symptom")) {
      if (q.symptom_keys?.includes(sym)) add(q, "urgent_check");
    }
  }
  for (const q of byGroup("safety")) add(q, "safety");
  for (const q of byGroup("history")) {
    const relevant = (inp.qset.history_relevance[q.fact_key] ?? []).some((s) => symptoms.includes(s));
    if (q.always_ask || relevant) add(q, "history");
  }
  for (const q of byGroup("concern")) add(q, "concern");

  if (inp.elapsedS > TIME_LIMIT_S) {
    const keep = ordered.filter((q) => q.band === "safety" || q.band === "concern");
    return {
      allowed: keep.slice(0, MAX_ALLOWED), all_remaining: keep,
      not_reached: ordered.filter((q) => q.band !== "safety" && q.band !== "concern"), time_limited: true,
    };
  }
  return { allowed: ordered.slice(0, MAX_ALLOWED), all_remaining: ordered, not_reached: [], time_limited: false };
}
