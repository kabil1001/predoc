// Turns a completed intake into the three sections a doctor reads in order — complaint, then
// symptoms, then health history — and marks the rows that deserve more emphasis.
//
// READ THIS BEFORE CHANGING THE RULES. PreDoc does not diagnose, and this file must not start.
// Everything below is a *presentation* rule, not a clinical inference: it decides what is shown
// first and what is set in bolder type, never what any of it means. No rule combines findings
// into a score, a suggestion, or a likelihood. Each emphasised row carries the plain reason it
// was emphasised, so a clinician can see the rule rather than trust it. The treating doctor does
// the diagnosing; this just stops the one line that matters being buried under ten that are not.
//
// The emphasis rules, deliberately shallow and explainable:
//   1. The patient said during the intake that they feel very unwell (the red flag the engine
//      latches as `urgentRaised`).
//   2. A symptom they volunteered that sits in the top band of the shared symptom vocabulary
//      (fact-keys.json orders these: chest pain, breathlessness, fainting).
//   3. A severity they scored at 7 or more out of 10.
//   4. A "yes" to a question a doctor asks precisely because the answer changes what happens
//      next — pain radiating, pain on exertion, sweating with it.
//   5. Standing conditions, current medicines and drug allergies — the background that changes
//      what can safely be prescribed.
// Everything else still appears, just without emphasis. Nothing is dropped: whatever the section
// mapping does not claim lands in "Other answers".
import { symptomVocabulary } from "../../../patient-web/src/engine/planner";
import type { FindingOut, SessionDetailOut } from "./apiClient";

const TOP_SYMPTOM_PRIORITY = 3;
const SEVERITY_THRESHOLD = 7;

export interface SummaryRow {
  label: string;
  value: string;
  /** True when one of the rules above fired. Purely about weight on the page. */
  emphasis: boolean;
  /** Present only when emphasised: the plain reason, shown to the doctor. */
  why?: string;
}

export interface SummarySection {
  key: "complaint" | "symptoms" | "history" | "other";
  heading: string;
  rows: SummaryRow[];
}

/** Features whose answer changes immediate management, keyed on the trailing part of the fact
 * key so they apply to whichever symptom carries them. */
const DECISIVE_SUFFIX: Record<string, string> = {
  radiation: "Pain radiating",
  exertion: "Worse on exertion",
};
const DECISIVE_FACT: Record<string, string> = {
  "sweating.present": "Sweating with the pain",
};

/** Health-history facts, with the label a doctor would expect to read. */
const HISTORY_FACTS: Record<string, string> = {
  "history.conditions": "Standing conditions",
  "history.diabetes": "Diabetes",
  "history.high_bp": "High blood pressure",
  "history.tobacco": "Tobacco use",
  "history.heart_attack_stroke": "Previous heart attack or stroke",
  "medicines.current": "Current medicines",
  "allergy.drug": "Drug allergies",
  tests_done: "Tests already done",
};

/** The engine stores a yes/no answer as `"yes (the question that was asked)"` — right for an audit
 * trail, wrong for a summary line where the question is already the row's label. */
function shortValue(text: string): string {
  const stripped = text.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const out = stripped || text.trim();
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : out;
}

function titleCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function prettyFact(key: string): string {
  return titleCase(key.split(/[._]/).join(" "));
}

function isAffirmative(f: FindingOut): boolean {
  if (f.status !== "answered" || f.kind === "negative") return false;
  return f.value !== false && f.value !== null && f.value !== undefined && f.value !== "";
}

/** The engine stores a duration as `"<n> <unit>"` with a bare singular unit ("2 day"), which is
 * how it is compared, not how it should be read. */
function readableDuration(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /^(\d+(?:\.\d+)?)\s+(hour|day|week|month|year)$/.exec(value.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return `${m[1]} ${m[2]}${n === 1 ? "" : "s"}`;
}

function answeredValue(f: FindingOut): string {
  if (f.status === "not_answered") return "Not answered";
  if (f.status === "not_asked") return "Not asked";
  if (f.status === "unclear") return "Unclear";
  if (f.kind === "negative") return "No";
  return readableDuration(f.value) ?? (shortValue(f.value_text_en) || "Yes");
}

export interface IntakeSummary {
  /** The red flag the patient raised, if any — rendered as its own banner, above everything. */
  urgent: boolean;
  sections: SummarySection[];
}

export function summarise(detail: SessionDetailOut): IntakeSummary {
  const vocab = symptomVocabulary();
  const complaint: SummaryRow[] = [];
  const symptoms: SummaryRow[] = [];
  const history: SummaryRow[] = [];
  const other: SummaryRow[] = [];

  // --- Complaint: the patient's own opening words, before anything was parsed out of them. ----
  const opening = detail.questionnaire[0];
  if (opening?.answer) {
    complaint.push({
      label: "In their words",
      value: opening.answer,
      emphasis: true,
      why: "The patient's own answer to the opening question.",
    });
  }
  if (detail.urgent) {
    complaint.push({
      label: "Said they feel very unwell",
      value: "Reported during the intake",
      emphasis: true,
      why: "The patient volunteered that they feel very unwell.",
    });
  }

  for (const f of detail.findings) {
    const suffix = f.fact_key.split(".").pop() ?? "";
    const affirmative = isAffirmative(f);

    // --- A volunteered symptom. Top-band ones are emphasised. -------------------------------
    if (f.fact_key.endsWith(".present")) {
      const sym = f.fact_key.slice(0, -".present".length);
      const meta = vocab[sym];
      if (meta) {
        const top = affirmative && meta.priority <= TOP_SYMPTOM_PRIORITY;
        complaint.push({
          label: titleCase(meta.label_en),
          value: affirmative ? "Reported" : answeredValue(f),
          emphasis: top,
          ...(top
            ? { why: `Volunteered symptom, priority ${meta.priority} in the shared symptom list.` }
            : {}),
        });
        continue;
      }
      // A ".present" fact outside the vocabulary (e.g. sweating) is a symptom detail, not a
      // complaint — fall through so the decisive-feature rule below can claim it.
    }

    // --- Decisive yes/no features ------------------------------------------------------------
    const decisive = DECISIVE_FACT[f.fact_key] ?? DECISIVE_SUFFIX[suffix];
    if (decisive) {
      symptoms.push({
        label: decisive,
        value: answeredValue(f),
        emphasis: affirmative,
        ...(affirmative
          ? { why: "Answered yes to a question whose answer changes what happens next." }
          : {}),
      });
      continue;
    }

    // --- Severity ----------------------------------------------------------------------------
    if (suffix === "severity") {
      const high = typeof f.value === "number" && f.value >= SEVERITY_THRESHOLD;
      symptoms.push({
        label: "Severity",
        value: answeredValue(f),
        emphasis: high,
        ...(high ? { why: `Patient scored this ${String(f.value)}/10, at or above ${SEVERITY_THRESHOLD}.` } : {}),
      });
      continue;
    }

    // --- Health history ----------------------------------------------------------------------
    const historyLabel = HISTORY_FACTS[f.fact_key];
    if (historyLabel) {
      history.push({
        label: historyLabel,
        value: answeredValue(f),
        emphasis: affirmative,
        ...(affirmative ? { why: "Standing history, medicines or allergies." } : {}),
      });
      continue;
    }

    // --- Remaining symptom detail (duration and anything else about a known symptom) ---------
    const owner = f.fact_key.split(".")[0];
    if (vocab[owner]) {
      symptoms.push({ label: titleCase(suffix), value: answeredValue(f), emphasis: false });
      continue;
    }

    other.push({ label: prettyFact(f.fact_key), value: answeredValue(f), emphasis: false });
  }

  const sections: SummarySection[] = [
    { key: "complaint", heading: "Complaint", rows: complaint },
    { key: "symptoms", heading: "Symptoms", rows: symptoms },
    { key: "history", heading: "Health history", rows: history },
    { key: "other", heading: "Other answers", rows: other },
  ];

  // Emphasised rows first inside each section, original order preserved within each group.
  for (const s of sections) {
    s.rows = [...s.rows.filter((r) => r.emphasis), ...s.rows.filter((r) => !r.emphasis)];
  }

  return { urgent: detail.urgent, sections: sections.filter((s) => s.rows.length > 0) };
}
