// FR-006 / T055: once someone answers for the patient, every later question is addressed to
// that caregiver ("What is the patient's name?"), never to the patient ("What is your name?").
import { t } from "./prompts";

export type Speaker = { role: "patient" | "caregiver" | null | undefined; relation?: string | null };

const CAREGIVER_VARIANTS: Record<string, string> = {
  name_question: "name_question_caregiver",
  age_question: "age_question_caregiver",
  sex_question: "sex_question_caregiver",
};

export function promptId(id: string, speaker: Speaker): string {
  return speaker.role === "caregiver" && CAREGIVER_VARIANTS[id] ? CAREGIVER_VARIANTS[id] : id;
}

export function phrase(lang: string, id: string, speaker: Speaker, vars: Record<string, string | number> = {}): string {
  return t(lang, promptId(id, speaker), vars);
}
