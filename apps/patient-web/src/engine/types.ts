// Shared types for the no-backend client-side engine — mirrors the shapes the real FastAPI
// backend used to expose (services/api/app/{intake,ai,doctors}/*.py), so apiClient.ts can keep
// its existing function signatures unchanged (see apiClient.ts's own header comment).

export type AnswerType = "free_text" | "yes_no" | "duration" | "scale_0_10" | "choice";

export interface QuestionDef {
  key: string;
  group: string;
  symptom_keys: string[] | null;
  fact_key: string;
  answer_type: AnswerType;
  choices: string[] | null;
  always_ask: boolean;
  locked: boolean;
  condition: { sex?: string; age_min?: number; age_max?: number } | null;
  priority: number;
  text: Record<string, string>;
}

export interface LoadedSet {
  key: string;
  questions: QuestionDef[];
  history_relevance: Record<string, string[]>;
}

export function isTemplate(q: QuestionDef): boolean {
  return !!q.symptom_keys && q.symptom_keys.includes("*");
}

export interface QInstance {
  id: string;
  question: QuestionDef;
  fact_key: string;
  symptom: string | null;
  band: string;
}

export interface Plan {
  allowed: QInstance[];
  all_remaining: QInstance[];
  not_reached: QInstance[];
  time_limited: boolean;
}

export type FindingKind = "symptom_detail" | "positive" | "negative" | "background" | "concern";
export type FindingStatus = "answered" | "unclear" | "not_answered" | "not_asked";

export interface FindingView {
  fact_key: string;
  kind: FindingKind;
  value: unknown;
  status: FindingStatus;
}

export interface Finding extends FindingView {
  id: string;
  value_text_en: string;
  source_turn_ids: string[];
  superseded_by: string | null;
}

export interface FindingUpdate {
  fact_key: string;
  kind: FindingKind;
  value: unknown;
  value_text_en: string;
  status: FindingStatus;
  evidence_quote_en?: string;
}

export interface Intents {
  repeat: boolean;
  dont_know: boolean;
  correction: boolean;
  asks_medicine: boolean;
  asks_diagnosis: boolean;
  feels_very_unwell: boolean;
}

export function emptyIntents(): Intents {
  return {
    repeat: false, dont_know: false, correction: false,
    asks_medicine: false, asks_diagnosis: false, feels_very_unwell: false,
  };
}

export interface TurnResult {
  findings: FindingUpdate[];
  intents: Intents;
}

export type SessionStatus =
  | "STARTED" | "LANGUAGE" | "SPEAKER_ROLE" | "CONSENT" | "DOCTOR_SELECT" | "DEMOGRAPHICS"
  | "DECLINED" | "EXPIRED" | "INTERVIEW" | "RECAP" | "COMPLETE" | "ABANDONED";

export interface DoctorBrief {
  doctor_id: string;
  full_name: string;
  department: string;
  room_no: string | null;
}

export interface TapOption {
  value: string;
  label: string;
}

export interface PromptOut {
  caption: string;
  audio_base64: string | null;
  question_id: string | null;
  input: "voice" | "voice_or_tap";
  tap_options: TapOption[] | null;
  /** "Question N of M" for the progress nav — M is a live estimate (covered-so-far + still
   * outstanding), not a fixed constant, since an adaptive question set can discover more
   * questions as symptoms come up; for a flat/unconditional set it stays constant throughout. */
  question_number: number;
  question_total: number;
}

export interface RecapOut {
  caption: string;
  audio_base64: string | null;
}

export interface InterviewOut {
  status: SessionStatus;
  prompt?: PromptOut | null;
  recap?: RecapOut | null;
  urgent_alert?: boolean;
  elapsed_seconds?: number;
  time_limit_seconds?: number;
  token?: string | null;
  token_caption?: string | null;
  token_audio_base64?: string | null;
}

export interface TranscriptTurn {
  speaker: "patient" | "predoc";
  text: string;
  question_id: string | null;
  /** The English twin of `text` for a patient turn, when the clip carried one (see
   * engine/fakeSpeech.ts). The doctor only ever reads English, so this is what their view shows;
   * `text` stays exactly what the patient said, which is what the patient's own review replays. */
  text_en?: string | null;
  /** Prompt-string id of a fixed line that preceded the question on this turn — currently the
   * guardrail deflections (`doctor_will_explain`, `ask_doctor_medicines`). `transcript()`
   * re-renders questions from the question set so captions follow the current language, which
   * used to drop this prefix: the recap and the back/forward review then showed the same
   * question twice with no reason given, the first paired with what looked like a stray answer.
   * Keeping the id (not the rendered text) means the prefix follows the language too. */
  prefix_id?: string | null;
}
