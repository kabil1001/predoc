// Client for the patient "API" — every page in this app still calls through `api.*` exactly as
// before, but there is no network and no backend behind it any more: each method delegates to a
// DemoSession (../engine/session.ts), an in-memory, client-side simulation of the question
// planner, offline keyword/intent model, doctor voice-match and recap/token logic that used to
// live in services/api. See the constitution amendment (Articles IV/V/IX) for what this gives
// up versus a real backend (durable consent record, encrypted retention/deletion, real doctor
// login/publishing, cross-device token uniqueness) — none of that applies to this static demo.
import { ApiError } from "../engine/apiError";
import { decodeClip } from "../engine/fakeSpeech";
import { DemoSession, doctorById, hospitalOut, patientKey } from "../engine/session";
import type { DoctorBrief, InterviewOut as EngineInterviewOut, SessionStatus, TranscriptTurn } from "../engine/types";

export type HospitalOut = ReturnType<typeof hospitalOut>;
export interface SessionOut {
  status: SessionStatus;
  language: string | null;
  next_prompt_id: string;
  speaker_role: string | null;
  caregiver_relation: string | null;
  doctor: DoctorBrief | null;
  prompt?: InterviewOut["prompt"];
  recap?: InterviewOut["recap"];
  urgent_alert?: boolean;
  elapsed_seconds?: number;
  time_limit_seconds?: number;
  token?: string | null;
  token_caption?: string | null;
  token_audio_base64?: string | null;
}
export interface LanguageOut { language: string | null; confidence: number; needs_confirmation: boolean; candidates: string[] | null }
export interface SpeakerOut { role: string | null; relation: string | null; status: SessionStatus; next_prompt_id: string }
export interface ConsentOut { status: SessionStatus; next_prompt_id: string }
export type DoctorOut = DoctorBrief;
export interface DoctorListOut { doctors: DoctorOut[]; sorted_by: string; eligible_count: number }
export type MatchOut = DoctorOut & { score: number };
export interface ConfirmDoctorOut { status: SessionStatus; doctor: DoctorBrief; next_prompt_id: string }
export interface DemographicsOut { status: SessionStatus; next_prompt_id: string }
export interface ParsedField {
  field: string;
  value: string | number | null;
  /** Same field parsed from the clip's English twin, when it carried one. */
  value_en: string | number | null;
  transcript: string;
}
export type InterviewOut = EngineInterviewOut;
export type PromptOut = NonNullable<InterviewOut["prompt"]>;
export interface TurnPreviewOut { text: string; confidence: number; low_confidence: boolean }
export interface TranscriptOut { turns: TranscriptTurn[] }
export type TranscriptTurnOut = TranscriptTurn;
export type Relation = "son" | "daughter" | "mother" | "father" | "husband" | "wife" | "other";

export { ApiError };

const STORAGE_PREFIX = "predoc.session.";
const STATE_PREFIX = "predoc.session-state.";
const sessions = new Map<string, DemoSession>();

export interface SessionRef {
  id: string;
  token: string;
  slug: string;
}

// The token lives only on this device, keyed by session id, so reopening the link resumes —
// unchanged from before, still a real (if purely local) convenience with no backend involved.
export function saveSession(ref: SessionRef): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + ref.id, JSON.stringify({ token: ref.token, slug: ref.slug }));
  } catch {
    /* private mode: resume just won't work */
  }
}

export function loadSession(id: string): SessionRef | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + id);
    if (!raw) return null;
    const { token, slug } = JSON.parse(raw) as { token: string; slug: string };
    return { id, token, slug };
  } catch {
    return null;
  }
}

// A reload drops the in-memory engine (there's no backend to resume from), so the whole
// DemoSession's plain-data state — findings, turns, planner position, everything — is mirrored
// to localStorage after every mutation and restored from there on next access. This is the
// "same-tab reload recovery" the constitution amendment (Article V) describes in place of real
// server-side persistence; it does not survive a cleared cache or a different device.
function persist(id: string, session: DemoSession): void {
  try {
    localStorage.setItem(STATE_PREFIX + id, JSON.stringify(session));
  } catch {
    /* private mode / storage full: state just won't survive a reload */
  }
  dropEarlierVisitsBySamePatient(id, session);
}

/** One completed intake per patient, ever.
 *
 * Every run of the demo creates a fresh session id, so replaying it as the same person left a
 * second (third, fourth…) completed record behind. They all describe one patient, and the doctor
 * view listed every one of them — which is how a single journey came to show four entries.
 *
 * Collapsing them only at display time is not enough: the records keep accumulating, and records
 * written before tokens were made stable each carry a different token, so there is nothing to
 * collapse them on later. The duplicate is removed at the source instead, as soon as an intake is
 * submitted. Only COMPLETE records are touched — an interview still in progress is never another
 * visit's duplicate, it is someone mid-answer. */
function dropEarlierVisitsBySamePatient(keepId: string, session: DemoSession): void {
  if (session.status !== "COMPLETE") return;
  const key = patientKey(session);
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const storageKey = localStorage.key(i);
      if (!storageKey?.startsWith(STATE_PREFIX)) continue;
      if (storageKey.slice(STATE_PREFIX.length) === keepId) continue;
      const raw = localStorage.getItem(storageKey);
      if (!raw) continue;
      const other = JSON.parse(raw) as Parameters<typeof patientKey>[0] & { status?: string };
      if (other.status === "COMPLETE" && patientKey(other) === key) stale.push(storageKey);
    }
    for (const k of stale) {
      localStorage.removeItem(k);
      sessions.delete(k.slice(STATE_PREFIX.length));
    }
  } catch {
    /* storage blocked or a record unreadable: worst case a duplicate row lingers in the list */
  }
}

function get(s: SessionRef): DemoSession {
  let session = sessions.get(s.id);
  if (!session) {
    try {
      const raw = localStorage.getItem(STATE_PREFIX + s.id);
      if (raw) session = Object.assign(new DemoSession(), JSON.parse(raw) as object);
    } catch {
      /* ignore; falls through to unknown_session below */
    }
  }
  if (!session) throw new ApiError(404, { error: "unknown_session" });
  sessions.set(s.id, session);
  return session;
}

/** Runs one mutation against the session named by `s`, then mirrors its new state to
 * localStorage so a reload can resume from it. */
function run<T>(s: SessionRef, fn: (session: DemoSession) => T): T {
  const session = get(s);
  const result = fn(session);
  persist(s.id, session);
  return result;
}

export const api = {
  hospital: (slug: string): Promise<HospitalOut> => Promise.resolve(hospitalOut(slug)),

  createSession: (slug: string): Promise<SessionRef> => {
    const id = crypto.randomUUID();
    const session = new DemoSession();
    sessions.set(id, session);
    persist(id, session);
    const ref = { id, token: crypto.randomUUID(), slug };
    saveSession(ref);
    return Promise.resolve(ref);
  },

  // `sessionOut()` is not a pure read: it runs the same `view()` the interview uses, which can
  // expire an idle session to ABANDONED, re-point the pending question, or — when the planner is
  // exhausted — run the whole INTERVIEW → RECAP transition. Reading it through `get()` left all
  // of that only in memory, so a reload replayed from pre-transition state and pushed a second
  // recap turn. Same for `previewTurn()`, which expires an idle session before answering.
  session: (s: SessionRef): Promise<SessionOut> =>
    Promise.resolve(run(s, (session) => session.sessionOut() as unknown as SessionOut)),

  setLanguage: (s: SessionRef, lang: string): Promise<LanguageOut> =>
    Promise.resolve(run(s, (session) => {
      session.setLanguage(lang);
      return { language: lang, confidence: 1.0, needs_confirmation: false, candidates: null };
    })),

  setSpeaker: (s: SessionRef, body: { role: "patient" | "caregiver"; relation?: Relation; no_caregiver?: boolean }): Promise<SpeakerOut> =>
    Promise.resolve(run(s, (session) =>
      session.setSpeaker(body.role, body.role === "caregiver" ? (body.relation ?? "other") : null, body.no_caregiver ?? false))),

  consent: (s: SessionRef, given: boolean): Promise<ConsentOut> => Promise.resolve(run(s, (session) => session.giveConsent(given))),

  doctors: (s: SessionRef, q = ""): Promise<DoctorListOut> => Promise.resolve(get(s).listDoctors(q)),

  voiceMatch: async (s: SessionRef, clip: Blob): Promise<{ matches: MatchOut[] }> => {
    const { text } = await decodeClip(clip);
    return run(s, (session) => session.voiceMatchDoctors(text));
  },

  confirmDoctor: (s: SessionRef, doctorId: string): Promise<ConfirmDoctorOut> =>
    Promise.resolve(run(s, (session) => session.confirmDoctor(doctorId))),

  parseDemographic: async (s: SessionRef, field: "name" | "age" | "sex", clip: Blob): Promise<ParsedField> => {
    const { text, textEn } = await decodeClip(clip);
    return get(s).parseDemographicClip(field, text, textEn);
  },

  startInterview: (s: SessionRef): Promise<InterviewOut> => Promise.resolve(run(s, (session) => session.start())),

  /** Transcribe-only, confirm-before-commit: the patient sees this text and taps Confirm
   * (→ sendVoice, same clip) or Retry (discards it, nothing happened). */
  previewVoice: async (s: SessionRef, clip: Blob): Promise<TurnPreviewOut> => {
    const { text, confidence } = await decodeClip(clip);
    return run(s, (session) => session.previewTurn(text, confidence));
  },

  transcript: (s: SessionRef): Promise<TranscriptOut> => Promise.resolve(get(s).transcript()),

  sendVoice: async (s: SessionRef, clip: Blob, questionId?: string | null): Promise<InterviewOut> => {
    const { text, confidence, textEn } = await decodeClip(clip);
    return run(s, (session) => session.turn({ text, confidence, textEn, questionId: questionId ?? null }));
  },

  sendTap: (s: SessionRef, tapValue: string, questionId?: string | null): Promise<InterviewOut> =>
    Promise.resolve(run(s, (session) => session.turn({ tapValue, questionId: questionId ?? null }))),

  confirmRecap: (s: SessionRef, confirmed: boolean): Promise<InterviewOut> =>
    Promise.resolve(run(s, (session) => session.confirmRecap(confirmed))),

  useTapMode: (s: SessionRef): Promise<InterviewOut> => Promise.resolve(run(s, (session) => session.useTapMode())),

  demographics: (
    s: SessionRef,
    body: { name: string; age: number; sex: "male" | "female" | "other"; name_en?: string | null },
  ): Promise<DemographicsOut> =>
    Promise.resolve(run(s, (session) => session.setDemographics(body.name, body.age, body.sex, body.name_en))),
};

export { doctorById };
