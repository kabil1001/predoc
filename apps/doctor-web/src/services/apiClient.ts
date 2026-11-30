// Doctor-side data access. There is no backend any more (see the repo README): the patient app
// mirrors each session to localStorage under `predoc.session-state.<id>`, and this reads those
// records back. Same function names and shapes as the old `/api/d` client, so App.tsx did not
// have to change shape to follow.
//
// Scope, stated plainly because it matters for a demo: this only ever sees intakes completed in
// THIS browser profile, on this device, at the same origin. In apps/demo-web the patient and
// doctor views are served from one origin, so an intake finished in the patient view shows up
// here immediately. Running apps/patient-web (:5173) and apps/doctor-web (:5174) separately gives
// each its own origin and therefore its own storage, and the doctor view will look empty — that
// is not a bug, it is what "no backend" costs.
import { HOSPITAL, eligibleDoctors } from "../../../patient-web/src/engine/data/doctors";
import { patientKey } from "../../../patient-web/src/engine/session";
import type { Finding, TranscriptTurn } from "../../../patient-web/src/engine/types";

const STATE_PREFIX = "predoc.session-state.";

export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: unknown,
  ) {
    super(`API ${status}`);
  }
}

export interface DoctorSummaryOut {
  doctor_id: string;
  full_name: string;
  department: string;
  room_no: string | null;
}

export interface SessionListItem {
  session_id: string;
  token: string | null;
  patient_name: string | null;
  patient_age: number | null;
  patient_sex: string | null;
  urgent: boolean;
}

export interface FindingOut {
  fact_key: string;
  kind: string;
  /** The parsed value (boolean, number, string) — kept alongside the English text so the
   * highlighting rules can compare numbers rather than parse "8/10" back out of a label. */
  value: unknown;
  value_text_en: string;
  status: string;
}

export interface TurnOut {
  seq: number;
  speaker: "patient" | "predoc";
  text_en: string;
  language: string;
  low_fidelity: boolean;
}

/** One question as it was put to the patient, with the answer they gave — the "whole
 * questionnaire" view, as opposed to the raw turn-by-turn transcript. */
export interface QuestionAnswerOut {
  question_id: string;
  question: string;
  answer: string | null;
}

export interface SessionDetailOut {
  session_id: string;
  token: string | null;
  patient_name: string | null;
  patient_age: number | null;
  patient_sex: string | null;
  speaker_role: string | null;
  caregiver_relation: string | null;
  language: string | null;
  doctor_name: string | null;
  department: string | null;
  urgent: boolean;
  completed_at: string | null;
  findings: FindingOut[];
  turns: TurnOut[];
  questionnaire: QuestionAnswerOut[];
}

/** The shape the patient app serialises. Only the fields read here are declared. */
interface StoredSession {
  status?: string;
  language?: string | null;
  speakerRole?: string | null;
  caregiverRelation?: string | null;
  doctor?: { doctorId: string; fullName: string; department: string } | null;
  questionSet?: { questions: { key: string; text: Record<string, string> }[] } | null;
  patientName?: string | null;
  patientNameEn?: string | null;
  patientAge?: number | null;
  patientSex?: string | null;
  findings?: Finding[];
  turns?: TranscriptTurn[];
  token?: string | null;
  urgentRaised?: boolean;
  lastActivityAt?: number | null;
}

function readAll(): { id: string; s: StoredSession }[] {
  const out: { id: string; s: StoredSession }[] = [];
  let store: Storage;
  try {
    store = window.localStorage;
  } catch {
    return out; // storage blocked entirely (private mode in some browsers)
  }
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key?.startsWith(STATE_PREFIX)) continue;
    try {
      const raw = store.getItem(key);
      if (raw) out.push({ id: key.slice(STATE_PREFIX.length), s: JSON.parse(raw) as StoredSession });
    } catch {
      /* a single unreadable record must not hide every other intake */
    }
  }
  return out;
}

/** Completed intakes for one doctor, newest first, one row per patient.
 *
 * An intake only reaches the doctor once the patient has submitted it — anything still in progress
 * is deliberately invisible here.
 *
 * De-duplication is on the PATIENT, not the token. The patient app already removes an earlier
 * completed record when the same person submits again, so in normal use there is nothing left to
 * collapse. This is for records written before that existed: each replay of the demo stored its
 * own session, and each got its own token back when tokens simply counted up — so one journey
 * could show as four rows, and there was no shared token to group them by. Keying on the patient
 * collapses those too. Newest wins: it is the one the patient most recently confirmed. */
function completedFor(doctorId: string): { id: string; s: StoredSession }[] {
  const newestFirst = readAll()
    .filter(({ s }) => s.status === "COMPLETE" && s.doctor?.doctorId === doctorId)
    .sort((a, b) => (b.s.lastActivityAt ?? 0) - (a.s.lastActivityAt ?? 0));
  const seen = new Set<string>();
  return newestFirst.filter(({ id, s }) => {
    // An unnamed intake is not evidence of the same person, so it never collapses with another.
    const key = s.patientName?.trim() ? patientKey(s) : `session:${id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The doctor reads English, always — whichever language the patient answered in. Falls back to
 * what was actually said only when no English form exists, which is better than showing nothing. */
function englishName(s: StoredSession): string | null {
  return s.patientNameEn?.trim() ? s.patientNameEn : (s.patientName ?? null);
}

function listItem(id: string, s: StoredSession): SessionListItem {
  return {
    session_id: id,
    token: s.token ?? null,
    patient_name: englishName(s),
    patient_age: s.patientAge ?? null,
    patient_sex: s.patientSex ?? null,
    urgent: Boolean(s.urgentRaised),
  };
}

/** Pairs each asked question with the answer that followed it — the same predoc→patient walk the
 * patient app's own review uses, but rendered for the clinician in English. */
function questionnaire(s: StoredSession): QuestionAnswerOut[] {
  const textFor = (qid: string | null): string => {
    if (!qid) return "";
    const def = s.questionSet?.questions.find((q) => q.key === qid.split(":")[0]);
    return def?.text.en ?? qid;
  };
  const out: QuestionAnswerOut[] = [];
  let pending: { question_id: string; question: string } | null = null;
  for (const turn of s.turns ?? []) {
    if (turn.speaker === "predoc") {
      pending =
        turn.question_id === "recap" || turn.question_id === "correction" || !turn.question_id
          ? null
          : { question_id: turn.question_id, question: textFor(turn.question_id) };
    } else if (pending) {
      // English twin wherever the clip carried one — see TranscriptTurn.text_en.
      out.push({ ...pending, answer: turn.text_en?.trim() || turn.text });
      pending = null;
    }
  }
  if (pending) out.push({ ...pending, answer: null }); // asked, never answered
  return out;
}

export const api = {
  doctors: (hospitalSlug: string): Promise<{ doctors: DoctorSummaryOut[] }> => {
    if (hospitalSlug !== HOSPITAL.public_slug) {
      return Promise.reject(new ApiError(404, { error: "unknown_hospital" }));
    }
    return Promise.resolve({
      doctors: eligibleDoctors().map((d) => ({
        doctor_id: d.doctorId,
        full_name: d.fullName,
        department: d.department,
        room_no: d.roomNo,
      })),
    });
  },

  sessions: (doctorId: string): Promise<{ sessions: SessionListItem[] }> =>
    Promise.resolve({ sessions: completedFor(doctorId).map(({ id, s }) => listItem(id, s)) }),

  session: (sessionId: string): Promise<SessionDetailOut> => {
    const found = readAll().find(({ id }) => id === sessionId);
    if (!found || found.s.status !== "COMPLETE") {
      return Promise.reject(new ApiError(404, { error: "unknown_session" }));
    }
    const { s } = found;
    return Promise.resolve({
      session_id: sessionId,
      token: s.token ?? null,
      patient_name: englishName(s),
      patient_age: s.patientAge ?? null,
      patient_sex: s.patientSex ?? null,
      speaker_role: s.speakerRole ?? null,
      caregiver_relation: s.caregiverRelation ?? null,
      language: s.language ?? null,
      doctor_name: s.doctor?.fullName ?? null,
      department: s.doctor?.department ?? null,
      urgent: Boolean(s.urgentRaised),
      completed_at: s.lastActivityAt ? new Date(s.lastActivityAt).toISOString() : null,
      // Superseded rows are the patient's earlier answer to a question they later corrected;
      // showing both would read as two conflicting findings.
      findings: (s.findings ?? [])
        .filter((f) => f.superseded_by === null)
        .map((f) => ({
          fact_key: f.fact_key,
          kind: f.kind,
          value: f.value,
          value_text_en: f.value_text_en,
          status: f.status,
        })),
      turns: (s.turns ?? []).map((turn, i) => ({
        seq: i,
        speaker: turn.speaker,
        // PreDoc's own lines are re-rendered in English by the patient engine's transcript();
        // a patient line uses its English twin when the clip carried one.
        text_en: turn.speaker === "patient" ? turn.text_en?.trim() || turn.text : turn.text,
        // Tagged only when the line is NOT English, so the doctor can see at a glance which lines
        // are the patient's own words untranslated rather than assuming everything was spoken in
        // English.
        language: turn.speaker === "patient" && !turn.text_en?.trim() ? (s.language ?? "en") : "en",
        low_fidelity: false,
      })),
      questionnaire: questionnaire(s),
    });
  },

  /** Resolve a token typed by the desk or read off the patient's phone to its session. Tokens are
   * unique per day in this build (see the patient engine's allocateToken), so a stale token from
   * a previous day can legitimately match nothing. */
  byToken: (doctorId: string, token: string): SessionListItem | null => {
    const want = token.trim().replace(/^0+(?=\d)/, "");
    const hit = completedFor(doctorId).find(
      ({ s }) => (s.token ?? "").replace(/^0+(?=\d)/, "") === want,
    );
    return hit ? listItem(hit.id, hit.s) : null;
  },
};
