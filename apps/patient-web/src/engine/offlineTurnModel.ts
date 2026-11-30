// Deterministic offline turn model — 1:1 port of services/api/app/ai/offline.py, since extended
// with Tamil, Telugu and Kannada cues (2026-11-30) so the languages this build offers are all
// actually understood, not just rendered. Cues are matched as case-insensitive substrings, so an
// inflected form containing the cue still matches.
//
// The ta/te/kn terms are best-effort machine-assisted translations and are NOT native-reviewed.
// A missing cue here is the difference between a symptom/intent being recorded for the clinician
// and being dropped. (The red patient-facing alert banner these also used to drive is gone — out
// of scope for this POC, see components/Screen.tsx — but `feels_very_unwell` is still latched on
// the session.) See data/fact-keys.json's `_meta`.
//
// Answers are stored for the clinician in English. A scripted demo line carries its own English
// twin (`text_en`, see services/ScriptedDemoContext.tsx) so the doctor's view reads cleanly in any
// patient language; without one, a non-English answer still falls back to the
// "[untranslated:<lang>]" marker, exactly as before.
import { durationIn, numbersIn } from "./numbers";
import { parseYesNo, words } from "./parsing";
import { symptomVocabulary } from "./planner";
import type { FindingUpdate, Intents, QInstance, TurnResult } from "./types";
import { emptyIntents } from "./types";

const DIAGNOSIS_CUES = [
  "what disease", "which disease", "is it serious", "what do i have", "kya bimari", "kaun si bimari",
  "bimari hai", "बीमारी", "गंभीर", "serious hai", "cancer", "heart attack hai",
  "தீவிரமான", "கடுமையான", "என்ன நோய்", "நோயா",           // ta: "serious", "severe", "what illness"
  "తీవ్రమైన", "ఏ జబ్బు", "జబ్బా", "సీరియస్",              // te
  "ಗಂಭೀರ", "ಯಾವ ಕಾಯಿಲೆ", "ಕಾಯಿಲೆಯೇ", "ಸೀರಿಯಸ್",         // kn
];
const MEDICINE_CUES = [
  "stop my", "stop the tablet", "stop taking", "should i take", "dawai band", "dawa band", "tablet band",
  "goli band", "दवा बंद", "दवाई बंद", "change my medicine", "kaun si dawai",
  "மருந்தை நிறுத்த", "மாத்திரை நிறுத்த",                   // ta: "stop the medicine/tablet"
  "మందు ఆపేయ", "మాత్ర ఆపే",                               // te
  "ಔಷಧಿ ನಿಲ್ಲಿಸ", "ಮಾತ್ರೆ ನಿಲ್ಲಿಸ",                        // kn
];
const CORRECTION_CUES = [
  "actually", "no wait", "sorry i meant", "galti", "nahi nahi", "नहीं नहीं", "matlab",
  "இல்லை இல்லை", "தவறு", "அதாவது",                        // ta: "no no", "mistake", "that is"
  "కాదు కాదు", "పొరపాటు", "అంటే",                          // te
  "ಇಲ್ಲ ಇಲ್ಲ", "ತಪ್ಪು", "ಅಂದರೆ",                           // kn
];
const UNWELL_CUES = [
  "very unwell", "can't breathe", "bahut kharab", "बहुत खराब", "behosh ho raha",
  "ரொம்ப மோசமாக", "மிகவும் மோசமாக", "தாங்க முடியவில்லை",   // ta: "very bad", "can't bear it"
  "చాలా నీరసంగా", "చాలా బాగాలేదు", "భరించలేక",             // te
  "ತುಂಬಾ ಸುಸ್ತಾಗಿದೆ", "ತುಂಬಾ ಕೆಟ್ಟದಾಗಿದೆ", "ಸಹಿಸಲಾಗುತ್ತಿಲ್ಲ", // kn
];

function has(text: string, cues: string[]): boolean {
  const t = text.toLowerCase();
  return cues.some((c) => t.includes(c));
}

export interface OfflineTurnRequest {
  utterance: string;
  lang: string;
  pending: QInstance | null;
  /** English twin of `utterance`, when the caller has one (the scripted demo always does). */
  textEn?: string | null;
}

export function offlineTurn(req: OfflineTurnRequest): TurnResult {
  const text = req.utterance.trim();
  const low = text.toLowerCase();
  const english = req.lang === "en" ? text : (req.textEn?.trim() || `[untranslated:${req.lang}] ${text}`);
  const intents: Intents = {
    ...emptyIntents(),
    asks_diagnosis: has(low, DIAGNOSIS_CUES),
    asks_medicine: has(low, MEDICINE_CUES),
    correction: has(low, CORRECTION_CUES),
    feels_very_unwell: has(low, UNWELL_CUES),
  };
  const findings: FindingUpdate[] = [];
  const add = (fact: string, kind: FindingUpdate["kind"], value: unknown, valueEn: string, status: FindingUpdate["status"] = "answered"): void => {
    findings.push({ fact_key: fact, kind, value, value_text_en: valueEn, status, evidence_quote_en: english.slice(0, 200) });
  };

  const vocab = symptomVocabulary();
  const mentioned = Object.entries(vocab)
    .filter(([, meta]) => meta.keywords.some((k) => low.includes(k.toLowerCase())))
    .map(([sym]) => sym);
  for (const sym of mentioned) add(`${sym}.present`, "positive", true, vocab[sym].label_en);

  // Which symptom a spoken duration belongs to is ambiguous when several are named, so only
  // attach it when exactly one is.
  const dur = durationIn(text);
  const owners = new Set(["chief_complaint", "correction", ...(mentioned.length === 1 ? [`${mentioned[0]}.duration`] : [])]);
  const durOwnerOk = req.pending !== null && owners.has(req.pending.fact_key);
  if (dur && mentioned.length === 1 && durOwnerOk) {
    add(`${mentioned[0]}.duration`, "symptom_detail", `${dur[0]} ${dur[1]}`, `${dur[0]} ${dur[1]}(s)`);
  }

  const p = req.pending;
  if (p && !(intents.asks_diagnosis || intents.asks_medicine) && !findings.some((f) => f.fact_key === p.fact_key)) {
    const yn = parseYesNo(text);
    const d = durationIn(text);
    const scaleNums = [...numbersIn(text)].filter((x) => x >= 0 && x <= 10);
    if (p.question.answer_type === "yes_no" && yn !== null) {
      add(p.fact_key, yn ? "positive" : "negative", yn, (yn ? "yes" : "no") + ` (${p.question.text.en ?? ""})`);
    } else if (p.question.answer_type === "duration" && d) {
      add(p.fact_key, "symptom_detail", `${d[0]} ${d[1]}`, `${d[0]} ${d[1]}(s)`);
    } else if (p.question.answer_type === "scale_0_10" && scaleNums.length > 0) {
      add(p.fact_key, "symptom_detail", Math.trunc(scaleNums[0]), `${Math.trunc(scaleNums[0])}/10`);
    } else if (p.question.answer_type === "free_text" && words(text).length > 0 && p.fact_key !== "chief_complaint") {
      const kind = p.fact_key === "concern" ? "concern" : (yn === false ? "negative" : "background");
      add(p.fact_key, kind, yn === false ? false : text, yn === false ? "no" : english);
    } else if (findings.length === 0) {
      add(p.fact_key, "symptom_detail", null, "", "unclear");
    }
  }

  return { findings, intents };
}
