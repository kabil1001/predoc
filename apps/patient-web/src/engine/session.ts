// The no-backend session orchestrator: replaces services/api/app/intake/{router,interview_router,
// interview}.py's HTTP endpoints with plain in-memory methods, one DemoSession instance per
// "session" (kept in a module-level map in apiClient.ts). Field names are kept snake_case to
// match exactly what the pages already destructure from the old JSON responses.
import { t } from "../services/prompts";
import { HOSPITAL, eligibleDoctors, doctorById, type DoctorRow } from "./data/doctors";
import { loadQuestionSet } from "./data/questionSets";
import { ApiError } from "./apiError";
import { mergeFindings } from "./findings";
import { controlIntent } from "./intents";
import { offlineTurn } from "./offlineTurnModel";
import { findInPlan, plan, planDefault, TIME_LIMIT_S } from "./planner";
import { parseAge, parseName, parseSex, parseSpeaker, type Relation } from "./parsing";
import { recapText } from "./recap";
import { LOW_STT_CONFIDENCE, tapOptions, tapToUpdate } from "./unclear";
import { rank as rankDoctors, type Candidate } from "./voiceMatch";
import type {
  DoctorBrief, Finding, FindingUpdate, InterviewOut, LoadedSet, Plan as PlanT, PromptOut,
  QInstance, SessionStatus, TranscriptTurn,
} from "./types";

const CORRECTION_ID = "correction";
const ABANDON_AFTER_MS = 30 * 60 * 1000;

const NEXT_PROMPT: Partial<Record<SessionStatus, string>> = {
  STARTED: "welcome", LANGUAGE: "speaker_question", SPEAKER_ROLE: "consent", CONSENT: "doctor_question",
  DOCTOR_SELECT: "name_question", DEMOGRAPHICS: "ready_for_interview", DECLINED: "see_doctor_as_usual",
  EXPIRED: "session_expired", INTERVIEW: "interview", RECAP: "recap", COMPLETE: "token",
  ABANDONED: "session_ended",
};
function nextPrompt(status: SessionStatus): string {
  return NEXT_PROMPT[status] ?? "ready_for_interview";
}

const CONSENTED = new Set<SessionStatus>(["CONSENT", "DOCTOR_SELECT", "DEMOGRAPHICS"]);
const PRE_CONSENT = new Set<SessionStatus>(["STARTED", "LANGUAGE", "SPEAKER_ROLE"]);

function requireStatus(status: SessionStatus, allowed: Set<SessionStatus>, action: string): void {
  if (!allowed.has(status)) throw new ApiError(409, { error: "wrong_state", action, status });
}

// Device-local token registry (per day), the closest approximation of the backend's
// per-hospital-per-IST-day uniqueness — see the constitution amendment: real cross-device token
// uniqueness needs a real backend, which this demo does not have.
//
// It records which token each patient already holds, not just the next free number, so ONE PATIENT
// GETS ONE TOKEN: replaying the demo as Suresh Pawar hands back 001 every time instead of climbing
// 001, 002, 003… A plain counter also restarts at 0 whenever the module is re-evaluated (every
// page reload), which used to hand the *next* patient a token already issued today — hence
// localStorage rather than a module variable. The in-memory copy is still the floor, so blocked
// storage degrades to "never repeats in this tab" rather than going backwards.
const TOKEN_REGISTRY_KEY = "predoc.tokens";
interface TokenRegistry {
  day: string;
  next: number;
  /** patient key -> token already issued today. */
  byPatient: Record<string, string>;
}
let tokenCounter = 0;
let tokenCounterDay: string | null = null;

/** The current IST calendar day. Deliberately not the device's local day and not UTC: the
 * counter is meant to reset once per hospital day, and a UTC day would roll it over at 05:30
 * IST, mid-clinic. */
function istDay(): string {
  const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function readRegistry(day: string): TokenRegistry {
  try {
    const raw = localStorage.getItem(TOKEN_REGISTRY_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<TokenRegistry>;
      if (saved.day === day && typeof saved.next === "number") {
        return { day, next: saved.next, byPatient: saved.byPatient ?? {} };
      }
    }
  } catch {
    /* private mode / blocked storage: fall through to a fresh registry */
  }
  return { day, next: 0, byPatient: {} };
}

/** Identifies the person, not the visit: the same name, age and sex seeing the same doctor is the
 * same patient walking back through the door, not a second one. Case and spacing are normalised so
 * "Suresh Pawar" and "suresh  pawar" are one person.
 *
 * Deliberately structural, not a `DemoSession`, so it can also be applied to a session parsed
 * straight out of localStorage — the storage purge and the doctor view both need exactly this
 * answer, and three slightly different versions of it would be three ways to disagree. */
export function patientKey(s: {
  doctor?: { doctorId: string } | null;
  patientName?: string | null;
  patientNameEn?: string | null;
  patientAge?: number | null;
  patientSex?: string | null;
}): string {
  // The English name first, so the same person is one person whichever language they answered in.
  const raw = s.patientNameEn?.trim() ? s.patientNameEn : (s.patientName ?? "");
  const name = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return [s.doctor?.doctorId ?? "?", name, s.patientAge ?? "?", s.patientSex ?? "?"].join("|");
}

function allocateToken(session: DemoSession): string {
  const day = istDay();
  // A tab left open across midnight must start the new day at 001, not carry yesterday's count.
  if (tokenCounterDay !== day) {
    tokenCounter = 0;
    tokenCounterDay = day;
  }
  const reg = readRegistry(day);
  const key = patientKey(session);

  // One patient, one token. Re-running the same intake returns the token they already hold.
  const existing = reg.byPatient[key];
  if (existing) {
    tokenCounter = Math.max(tokenCounter, Number(existing) || 0);
    return existing;
  }

  tokenCounter = Math.max(tokenCounter, reg.next) + 1;
  const token = String(tokenCounter).padStart(3, "0");
  try {
    localStorage.setItem(
      TOKEN_REGISTRY_KEY,
      JSON.stringify({ day, next: tokenCounter, byPatient: { ...reg.byPatient, [key]: token } }),
    );
  } catch {
    /* ignore — the in-memory counter still never repeats within this tab */
  }
  return token;
}

interface TurnInput {
  text?: string;
  confidence?: number;
  /** English twin of `text`, when the clip carried one — see engine/fakeSpeech.ts. */
  textEn?: string | null;
  tapValue?: string;
  questionId?: string | null;
}

export class DemoSession {
  status: SessionStatus = "STARTED";
  language: string | null = null;
  speakerRole: "patient" | "caregiver" | null = null;
  caregiverRelation: string | null = null;
  doctor: DoctorRow | null = null;
  questionSet: LoadedSet | null = null;
  patientName: string | null = null;
  /** The patient's name in English, when the clip carried an English twin. Identity has to be
   * language-independent: the same person answering in Hindi and in English would otherwise be
   * stored as two different names, take two tokens, and show up as two patients. */
  patientNameEn: string | null = null;
  patientAge: number | null = null;
  patientSex: string | null = null;

  findings: Finding[] = [];
  turns: TranscriptTurn[] = [];
  pendingQuestionId: string | null = null;
  pendingAttempts = 0;
  inputMode: "voice" | "tap" = "voice";
  correcting = false;
  interviewStartedAt: number | null = null;
  lastActivityAt: number | null = null;
  /** Latched once a turn reads `feels_very_unwell` (FLG-FR-009). It has to live on the session,
   * not only in InterviewPage's React state: that state is lost both on a reload and on the
   * remount App.tsx does when the recap correction cycle starts, which silently dropped the red
   * banner the spec calls persistent. */
  urgentRaised = false;
  token: string | null = null;
  tokenCaption: string | null = null;

  private nextTurnId = 1;

  lang(): string {
    return this.language ?? "en";
  }

  private expireIfIdle(): void {
    if (this.status === "INTERVIEW" && this.lastActivityAt !== null && Date.now() - this.lastActivityAt > ABANDON_AFTER_MS) {
      this.status = "ABANDONED";
    }
  }

  // ---- language / speaker / consent / doctor / demographics (router.py) ------------------

  setLanguage(lang: string): void {
    // Allowed pre-consent, post-consent, and during the interview/recap too — the persistent
    // language switcher lets the patient change language on every screen (see Screen.tsx).
    const allowed = new Set<SessionStatus>([...PRE_CONSENT, ...CONSENTED, "INTERVIEW", "RECAP"]);
    requireStatus(this.status, allowed, "language");
    this.language = lang;
    if (this.status === "STARTED") this.status = "LANGUAGE";
  }

  setSpeaker(role: "patient" | "caregiver", relation: Relation | null, noCaregiver: boolean): { role: string | null; relation: string | null; status: SessionStatus; next_prompt_id: string } {
    requireStatus(this.status, new Set(["LANGUAGE", "SPEAKER_ROLE"]), "speaker");
    if (noCaregiver) {
      this.status = "DECLINED";
      return { role: null, relation: null, status: this.status, next_prompt_id: "see_doctor_as_usual" };
    }
    this.speakerRole = role;
    this.caregiverRelation = role === "patient" ? null : (relation ?? "other");
    this.status = "SPEAKER_ROLE";
    return { role, relation: this.caregiverRelation, status: this.status, next_prompt_id: "consent" };
  }

  parseSpeakerClip(text: string): { role: "patient" | "caregiver"; relation: Relation | null } | null {
    return parseSpeaker(text);
  }

  giveConsent(given: boolean): { status: SessionStatus; next_prompt_id: string } {
    requireStatus(this.status, new Set(["SPEAKER_ROLE"]), "consent");
    this.status = given ? "CONSENT" : "DECLINED";
    return { status: this.status, next_prompt_id: given ? "doctor_question" : "see_doctor_as_usual" };
  }

  listDoctors(q: string): { doctors: DoctorBrief[]; sorted_by: "name"; eligible_count: number } {
    requireStatus(this.status, CONSENTED, "doctor_list");
    const all = eligibleDoctors();
    const needle = q.trim().toLowerCase();
    const filtered = needle ? all.filter((d) => d.fullName.toLowerCase().includes(needle) || d.department.toLowerCase().includes(needle)) : all;
    return {
      doctors: filtered.map((d) => ({ doctor_id: d.doctorId, full_name: d.fullName, department: d.department, room_no: d.roomNo })),
      sorted_by: "name", eligible_count: all.length,
    };
  }

  voiceMatchDoctors(text: string): { matches: (DoctorBrief & { score: number })[] } {
    requireStatus(this.status, CONSENTED, "doctor_voice_match");
    const all = eligibleDoctors();
    const candidates: Candidate[] = all.map((d) => ({ doctorId: d.doctorId, fullName: d.fullName, roomNo: d.roomNo }));
    const ranked = rankDoctors(text, candidates);
    return {
      matches: ranked.map(({ candidate, score }) => {
        const d = all.find((x) => x.doctorId === candidate.doctorId)!;
        return { doctor_id: d.doctorId, full_name: d.fullName, department: d.department, room_no: d.roomNo, score };
      }),
    };
  }

  confirmDoctor(doctorId: string): { status: SessionStatus; doctor: DoctorBrief; next_prompt_id: string } {
    requireStatus(this.status, new Set(["CONSENT", "DOCTOR_SELECT"]), "doctor_confirm");
    const doctor = eligibleDoctors().find((d) => d.doctorId === doctorId);
    if (!doctor) throw new ApiError(409, { error: "doctor_not_eligible", next_prompt_id: "doctor_question" });
    this.doctor = doctor;
    this.questionSet = loadQuestionSet(doctor.questionSetKey);
    this.status = "DOCTOR_SELECT";
    return {
      status: this.status,
      doctor: { doctor_id: doctor.doctorId, full_name: doctor.fullName, department: doctor.department, room_no: doctor.roomNo },
      next_prompt_id: "name_question",
    };
  }

  parseDemographicClip(
    field: "name" | "age" | "sex", text: string, textEn?: string | null,
  ): { field: string; value: string | number | null; value_en: string | number | null; transcript: string } {
    requireStatus(this.status, new Set(["CONSENT", "DOCTOR_SELECT"]), "demographics");
    const parser = { name: parseName, age: parseAge, sex: parseSex }[field];
    // The English twin is parsed with the same parser, so "मेरा नाम सुरेश पवार है" and
    // "My name is Suresh Pawar" both yield "Suresh Pawar" for the clinician and for identity.
    return {
      field,
      value: parser(text),
      value_en: textEn?.trim() ? parser(textEn) : null,
      transcript: text,
    };
  }

  setDemographics(
    name: string, age: number, sex: "male" | "female" | "other", nameEn?: string | null,
  ): { status: SessionStatus; next_prompt_id: string } {
    requireStatus(this.status, new Set(["CONSENT", "DOCTOR_SELECT"]), "demographics");
    if (this.speakerRole === "patient" && age < 18) {
      this.status = "DECLINED";
      this.doctor = null;
      this.questionSet = null;
      return { status: this.status, next_prompt_id: "needs_guardian" };
    }
    this.patientName = name.trim();
    // A name already written in Latin script is its own English form — that covers a typed name,
    // which has no spoken English twin to parse. Anything else stays unset rather than guessed at.
    const latinOnly = /^[\p{Script=Latin}\p{Mark}\d\s.'-]+$/u.test(this.patientName);
    this.patientNameEn = nameEn?.trim() ? nameEn.trim() : (latinOnly ? this.patientName : null);
    this.patientAge = age;
    this.patientSex = sex;
    this.status = "DEMOGRAPHICS";
    return { status: this.status, next_prompt_id: "ready_for_interview" };
  }

  // ---- interview (interview.py) -----------------------------------------------------------

  private context(): { qset: LoadedSet; findings: Finding[]; planResult: PlanT; elapsedS: number } {
    if (!this.questionSet) throw new ApiError(409, { error: "no_question_set" });
    const elapsedS = this.interviewStartedAt !== null ? (Date.now() - this.interviewStartedAt) / 1000 : 0;
    const planResult = plan({
      qset: this.questionSet,
      findings: this.findings.filter((f) => f.superseded_by === null),
      elapsedS, age: this.patientAge, sex: this.patientSex,
    });
    return { qset: this.questionSet, findings: this.findings, planResult, elapsedS };
  }

  private clock(elapsedS: number): { elapsed_seconds: number; time_limit_seconds: number } {
    return { elapsed_seconds: Math.trunc(elapsedS), time_limit_seconds: TIME_LIMIT_S };
  }

  private promptFor(q: QInstance | null, caption: string): PromptOut {
    const lang = this.lang();
    const offerTap = this.inputMode === "tap" || this.pendingAttempts >= 2;
    const { questionNumber, questionTotal } = this.questionProgress();
    return {
      caption, audio_base64: null, question_id: q ? q.id : (this.correcting ? CORRECTION_ID : null),
      input: offerTap ? "voice_or_tap" : "voice",
      tap_options: offerTap ? tapOptions(q, lang) : null,
      question_number: questionNumber, question_total: questionTotal,
    };
  }

  /** "Question N of M" for the progress nav — a live estimate recomputed on every prompt, not a
   * fixed constant: M = (questions already asked) + (still outstanding per the current plan). For
   * a flat/unconditional question set (e.g. the demo set) this stays constant throughout, which is
   * what makes "N / M" meaningful; for the adaptive general-medicine set M can grow as new
   * symptoms are discovered.
   *
   * Counted over *questions asked*, not over findings. Two earlier versions got this wrong by
   * counting the wrong entity: first raw turns (so every turn inflated the denominator to match
   * the numerator — always "N / N"), then covered fact_keys (so one answer naming three symptoms
   * jumped the count by three — a live "3 / 11" where "2 / 10" was right, because volunteered
   * symptoms like chest_pain.present are findings but were never questions). Distinct asked
   * question *instance* ids are immune to both: a re-ask repeats an id so it doesn't advance,
   * extra findings don't touch it, and instance ids keep it correct for templated question sets. */
  private questionProgress(): { questionNumber: number; questionTotal: number } {
    if (!this.questionSet) return { questionNumber: 1, questionTotal: 1 };
    const asked = new Set(
      this.turns
        .filter((t) => t.speaker === "predoc" && t.question_id && t.question_id !== "recap" && t.question_id !== CORRECTION_ID)
        .map((t) => t.question_id),
    ).size;
    // `asked` includes the question currently on screen, so the ones behind it are asked - 1.
    const questionNumber = Math.max(1, asked);
    return { questionNumber, questionTotal: questionNumber - 1 + this.context().planResult.all_remaining.length };
  }

  private pushTurn(
    speaker: "patient" | "predoc", text: string, questionId: string | null,
    prefixId: string | null = null, textEn: string | null = null,
  ): void {
    this.turns.push({ speaker, text, question_id: questionId, prefix_id: prefixId, text_en: textEn });
    this.nextTurnId += 1;
  }

  start(): InterviewOut {
    if (this.status === "DEMOGRAPHICS") {
      if (!this.doctor || !this.questionSet) throw new ApiError(409, { error: "no_doctor_selected" });
      this.status = "INTERVIEW";
      this.interviewStartedAt = Date.now();
      this.lastActivityAt = Date.now();
      // Every later question gets logged as a "predoc" turn inside turn() once it's chosen in
      // response to an answer — but the very first (opening) question is never chosen that way,
      // so without this it never gets a turn of its own. transcript.ts's buildHistoryFromTranscript
      // pairs each "predoc" turn with the patient turn right after it; without an opening turn here,
      // the patient's first answer has no question to pair with and silently drops out of the
      // back/forward review, shifting every later pair by one (the bug this fixes).
      const q = planDefault(this.context().planResult);
      if (q) {
        this.pendingQuestionId = q.id;
        this.pushTurn("predoc", q.question.text[this.lang()] ?? q.question.text.en ?? "", q.id);
      }
    } else if (!["INTERVIEW", "RECAP", "COMPLETE"].includes(this.status)) {
      throw new ApiError(409, { error: "wrong_state", status: this.status });
    }
    return this.view();
  }

  view(): InterviewOut {
    this.expireIfIdle();
    if (this.status === "INTERVIEW") {
      const ctx = this.context();
      const lang = this.lang();
      if (this.correcting) {
        return {
          status: this.status, prompt: this.promptFor(null, t(lang, "what_change")),
          urgent_alert: this.urgentRaised, ...this.clock(ctx.elapsedS),
        };
      }
      const q = (this.pendingQuestionId ? findInPlan(ctx.planResult, this.pendingQuestionId) : null) ?? planDefault(ctx.planResult);
      if (!q) return this.toRecap();
      this.pendingQuestionId = q.id;
      return {
        status: this.status, prompt: this.promptFor(q, q.question.text[lang] ?? q.question.text.en ?? ""),
        urgent_alert: this.urgentRaised, ...this.clock(ctx.elapsedS),
      };
    }
    if (this.status === "RECAP") {
      return { status: this.status, recap: this.lastRecap(), urgent_alert: this.urgentRaised };
    }
    if (this.status === "COMPLETE") {
      return { status: this.status, ...this.tokenView() };
    }
    return { status: this.status };
  }

  previewTurn(text: string, confidence: number): { text: string; confidence: number; low_confidence: boolean } {
    this.expireIfIdle();
    if (this.status !== "INTERVIEW") throw new ApiError(409, { error: "wrong_state", status: this.status });
    return { text, confidence, low_confidence: !text || confidence < LOW_STT_CONFIDENCE };
  }

  turn(input: TurnInput): InterviewOut {
    this.expireIfIdle();
    if (this.status !== "INTERVIEW") throw new ApiError(409, { error: "wrong_state", status: this.status });
    const lang = this.lang();
    const ctx = this.context();
    const pending = this.correcting
      ? null
      : this.pendingQuestionId
        ? findInPlan(ctx.planResult, this.pendingQuestionId)
        : planDefault(ctx.planResult);

    let text = "";
    let sttLow = false;
    let tapUpdate: FindingUpdate | null = null;
    const turnId = `t${this.nextTurnId}`;

    if (input.tapValue !== undefined) {
      const lastPromptOfferedTap = this.inputMode === "tap" || this.pendingAttempts >= 2;
      if (!lastPromptOfferedTap || !pending || (input.questionId && input.questionId !== pending.id)) {
        throw new ApiError(422, { error: "tap_not_offered" });
      }
      tapUpdate = tapToUpdate(pending, input.tapValue);
      if (!tapUpdate) throw new ApiError(422, { error: "invalid_tap_value" });
      const label = tapOptions(pending, lang).find((o) => o.value === input.tapValue)?.label ?? input.tapValue;
      text = label;
      this.pushTurn("patient", label, pending?.id ?? null, null, label);
    } else {
      text = (input.text ?? "").trim();
      const confidence = input.confidence ?? 0.0;
      sttLow = !text || confidence < LOW_STT_CONFIDENCE;
      this.pushTurn(
        "patient", text, pending ? pending.id : (this.correcting ? CORRECTION_ID : null),
        null, input.textEn ?? null,
      );
    }

    let findings: FindingUpdate[] = [];
    let intents = { repeat: false, dont_know: false, correction: false, asks_medicine: false, asks_diagnosis: false, feels_very_unwell: false };
    const control = !tapUpdate && !sttLow ? controlIntent(text, lang) : null;
    if (tapUpdate) {
      findings = [tapUpdate];
      intents.dont_know = tapUpdate.status === "not_answered";
    } else if (control === "repeat") {
      intents.repeat = true;
    } else if (control === "dont_know" && pending) {
      findings = [{ fact_key: pending.fact_key, kind: "background", value: null, value_text_en: "don't know", status: "not_answered" }];
      intents.dont_know = true;
    } else if (!sttLow) {
      const outcome = offlineTurn({ utterance: text, lang, pending, textEn: input.textEn ?? null });
      findings = outcome.findings;
      intents = outcome.intents;
    }

    const merged = mergeFindings(this.findings, findings, { turnId, pendingFact: pending ? pending.fact_key : null });
    this.findings = [...this.findings, ...merged.created];

    // A fixed, straightforward 8-question demo flow must never re-ask the same question — any
    // answer the offline model can't parse is simply recorded "unclear" immediately, and the
    // interview always moves on to the next question. (Previously this retried up to 2 times
    // before giving up, per spec FR-008 — see that FR's 2026-11-29 amendment note.)
    const clear = merged.created.length > 0 || merged.reconfirmed.length > 0 || intents.repeat || intents.asks_diagnosis || intents.asks_medicine;
    if (pending && !clear && !this.correcting) {
      this.findings.push({
        id: `f-unclear-${turnId}`, fact_key: pending.fact_key, kind: "symptom_detail", value: null,
        value_text_en: "", status: "unclear", source_turn_ids: [turnId], superseded_by: null,
      });
      this.pendingAttempts = 0;
    } else if (merged.answeredPending || (pending && merged.created.some((f) => f.fact_key === pending.fact_key))) {
      this.pendingAttempts = 0;
    }

    if (intents.feels_very_unwell) this.urgentRaised = true;
    this.lastActivityAt = Date.now();
    if (this.correcting) {
      this.correcting = false;
      return this.toRecap();
    }

    const ctx2 = this.context();
    if (ctx2.planResult.allowed.length === 0) return this.toRecap();
    const stillPending = pending ? findInPlan(ctx2.planResult, pending.id) : null;
    const fallbackDefault = planDefault(ctx2.planResult)!;
    let chosen: QInstance;
    let caption: string;
    let prefixId: string | null = null;
    if (intents.asks_diagnosis || intents.asks_medicine) {
      chosen = stillPending ?? fallbackDefault;
      prefixId = intents.asks_diagnosis ? "doctor_will_explain" : "ask_doctor_medicines";
      caption = `${t(lang, prefixId)} ${chosen.question.text[lang] ?? chosen.question.text.en ?? ""}`;
    } else if (intents.repeat) {
      chosen = stillPending ?? fallbackDefault;
      caption = chosen.question.text[lang] ?? chosen.question.text.en ?? "";
    } else {
      // The offline model never proposes a next_question_id (unlike a real Claude call), so the
      // doctor's own default-planned question and wording are always used here.
      chosen = fallbackDefault;
      caption = chosen.question.text[lang] ?? chosen.question.text.en ?? "";
    }
    if (chosen.id !== this.pendingQuestionId) this.pendingAttempts = 0;
    this.pendingQuestionId = chosen.id;
    this.pushTurn("predoc", caption, chosen.id, prefixId);

    return {
      status: this.status,
      prompt: this.promptFor(chosen, caption),
      urgent_alert: this.urgentRaised,
      ...this.clock(ctx2.elapsedS),
    };
  }

  /** The transcript is rendered in the session's *current* language, not echoed back in whatever
   * language each turn happened to be asked in. The patient can change language mid-interview, and
   * re-reading an earlier question in the language they just left would be worse than useless. A
   * question's wording exists in every language, so asked questions are re-rendered from the
   * question set; patient answers are only ever stored once and are returned as spoken.
   *
   * A turn's fixed prefix (`prefix_id`) is re-rendered the same way and kept in front of the
   * question. Without it a guardrail deflection collapsed to the bare question, so a re-ask read
   * as an identical repeat and the deflection answer under it looked misattributed — the "why is
   * 'Since when have you had this?' answered with 'Doctor, is it serious?'" report.
   *
   * (The map parameter is `turn`, not `t`: `t` is the imported translation function, which this
   * now needs in scope to render the prefix.) */
  transcript(): { turns: TranscriptTurn[] } {
    const lang = this.lang();
    const textFor = (questionId: string | null): string | null => {
      if (!questionId || !this.questionSet) return null;
      const def = this.questionSet.questions.find((q) => q.key === questionId.split(":")[0]);
      return def ? (def.text[lang] ?? def.text.en ?? null) : null;
    };
    return {
      turns: this.turns.map((turn) => {
        if (turn.speaker !== "predoc") return turn;
        const question = textFor(turn.question_id);
        if (question === null) return turn;
        return { ...turn, text: turn.prefix_id ? `${t(lang, turn.prefix_id)} ${question}` : question };
      }),
    };
  }

  private toRecap(): InterviewOut {
    const ctx = this.context();
    const covered = new Set(this.findings.filter((f) => f.superseded_by === null).map((f) => f.fact_key));
    for (const q of ctx.planResult.not_reached) {
      if (!covered.has(q.fact_key)) {
        this.findings.push({
          id: `f-notasked-${q.fact_key}`, fact_key: q.fact_key, kind: "background", value: null,
          value_text_en: "", status: "not_asked", source_turn_ids: [], superseded_by: null,
        });
      }
    }
    this.status = "RECAP";
    this.pendingQuestionId = null;
    this.pendingAttempts = 0;
    const caption = recapText(this.lang(), this.findings);
    this.pushTurn("predoc", caption, "recap");
    return { status: this.status, recap: { caption, audio_base64: null }, urgent_alert: this.urgentRaised };
  }

  private lastRecap(): { caption: string; audio_base64: string | null } {
    const last = [...this.turns].reverse().find((t2) => t2.question_id === "recap" && t2.speaker === "predoc");
    return { caption: last?.text ?? "", audio_base64: null };
  }

  confirmRecap(confirmed: boolean): InterviewOut {
    if (this.status !== "RECAP") throw new ApiError(409, { error: "wrong_state", status: this.status });
    if (!confirmed) {
      this.status = "INTERVIEW";
      this.correcting = true;
      this.lastActivityAt = Date.now();
      const caption = t(this.lang(), "what_change");
      this.pushTurn("predoc", caption, CORRECTION_ID);
      return { status: this.status, prompt: this.promptFor(null, caption), urgent_alert: this.urgentRaised };
    }
    this.token = allocateToken(this);
    this.tokenCaption = t(this.lang(), "token_readout", { token: this.token });
    this.status = "COMPLETE";
    return { status: this.status, ...this.tokenView() };
  }

  private tokenView(): { token: string | null; token_caption: string | null; token_audio_base64: string | null } {
    return { token: this.token, token_caption: this.tokenCaption, token_audio_base64: null };
  }

  useTapMode(): InterviewOut {
    if (this.status !== "INTERVIEW") throw new ApiError(409, { error: "wrong_state", status: this.status });
    this.inputMode = "tap";
    return this.view();
  }

  // ---- the GET /sessions/{id} equivalent ---------------------------------------------------

  sessionOut(): Record<string, unknown> {
    let extra: Record<string, unknown> = {};
    if (["INTERVIEW", "RECAP", "COMPLETE", "ABANDONED"].includes(this.status)) {
      const v = this.view();
      extra = { ...v };
      delete extra.status;
    }
    return {
      status: this.status,
      language: this.language,
      next_prompt_id: nextPrompt(this.status),
      speaker_role: this.speakerRole,
      caregiver_relation: this.caregiverRelation,
      doctor: this.doctor
        ? { full_name: this.doctor.fullName, department: this.doctor.department, room_no: this.doctor.roomNo }
        : null,
      ...extra,
    };
  }
}

/** Mirrors app/hospitals/router.py's `hospital_by_slug`: 404s on anything but the one bundled
 * hospital, so an unknown QR code still reaches the "invalid_qr" dead-end instead of silently
 * succeeding. */
export function hospitalOut(slug: string): { name: string; languages: string[]; local_language: string; prompt_audio_base_url: string } {
  if (slug !== HOSPITAL.public_slug) throw new ApiError(404, { error: "unknown_hospital", next_prompt_id: "invalid_qr" });
  return {
    name: HOSPITAL.name, languages: HOSPITAL.languages, local_language: HOSPITAL.local_language,
    prompt_audio_base_url: "/prompt-audio",
  };
}

export { doctorById };
