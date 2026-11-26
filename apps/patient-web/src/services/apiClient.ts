// Typed client for the patient API (/api/p). Types come from services/api/openapi.json.
import type { components } from "@predoc/api-types";

type Schemas = components["schemas"];
export type HospitalOut = Schemas["HospitalOut"];
export type SessionOut = Schemas["SessionOut"];
export type LanguageOut = Schemas["LanguageOut"];
export type SpeakerOut = Schemas["SpeakerOut"];
export type ConsentOut = Schemas["ConsentOut"];
export type DoctorListOut = Schemas["DoctorListOut"];
export type DoctorOut = Schemas["DoctorOut"];
export type MatchOut = Schemas["MatchOut"];
export type ConfirmDoctorOut = Schemas["ConfirmDoctorOut"];
export type DemographicsOut = Schemas["DemographicsOut"];
export type ParsedField = Schemas["ParsedField"];
export type InterviewOut = Schemas["InterviewOut"];
export type PromptOut = Schemas["PromptOut"];
export type Relation = "son" | "daughter" | "mother" | "father" | "husband" | "wife" | "other";

export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: unknown,
  ) {
    super(`API ${status}`);
  }
}

const BASE = "/api/p";
const STORAGE_PREFIX = "predoc.session.";

export interface SessionRef {
  id: string;
  token: string;
  slug: string;
}

// The token lives only on this device, keyed by session id, so reopening the link resumes.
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

async function request<T>(path: string, init: RequestInit = {}, session?: SessionRef): Promise<T> {
  const headers = new Headers(init.headers);
  if (session) headers.set("X-Session-Token", session.token);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const res = await fetch(BASE + path, { ...init, headers });
  const body = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (!res.ok) throw new ApiError(res.status, body?.detail ?? body);
  return body as T;
}

function audioForm(blob: Blob, extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.append("audio", blob, blob.type.includes("mp4") ? "clip.mp4" : "clip.webm");
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return form;
}

export const api = {
  hospital: (slug: string) => request<HospitalOut>(`/hospitals/${encodeURIComponent(slug)}`),

  createSession: async (slug: string): Promise<SessionRef> => {
    const out = await request<{ session_id: string; session_token: string }>("/sessions", {
      method: "POST",
      body: JSON.stringify({ hospital_slug: slug }),
    });
    const ref = { id: out.session_id, token: out.session_token, slug };
    saveSession(ref);
    return ref;
  },

  session: (s: SessionRef) => request<SessionOut>(`/sessions/${s.id}`, {}, s),

  setLanguage: (s: SessionRef, lang: string) =>
    request<LanguageOut>(`/sessions/${s.id}/language`, { method: "POST", body: JSON.stringify({ lang }) }, s),

  setSpeaker: (s: SessionRef, body: { role: "patient" | "caregiver"; relation?: Relation; no_caregiver?: boolean }) =>
    request<SpeakerOut>(`/sessions/${s.id}/speaker`, { method: "POST", body: JSON.stringify(body) }, s),

  consent: (s: SessionRef, given: boolean) => {
    const form = new FormData();
    form.append("given", String(given));
    form.append("method", "tap");
    return request<ConsentOut>(`/sessions/${s.id}/consent`, { method: "POST", body: form }, s);
  },

  doctors: (s: SessionRef, q = "") =>
    request<DoctorListOut>(`/sessions/${s.id}/doctors${q ? `?q=${encodeURIComponent(q)}` : ""}`, {}, s),

  voiceMatch: (s: SessionRef, clip: Blob) =>
    request<{ matches: MatchOut[] }>(`/sessions/${s.id}/doctors/voice-match`, { method: "POST", body: audioForm(clip) }, s),

  confirmDoctor: (s: SessionRef, doctorId: string) =>
    request<ConfirmDoctorOut>(`/sessions/${s.id}/doctor`, { method: "POST", body: JSON.stringify({ doctor_id: doctorId }) }, s),

  parseDemographic: (s: SessionRef, field: "name" | "age" | "sex", clip: Blob) =>
    request<ParsedField>(`/sessions/${s.id}/demographics/parse`, { method: "POST", body: audioForm(clip, { field }) }, s),

  startInterview: (s: SessionRef) => request<InterviewOut>(`/sessions/${s.id}/interview`, { method: "POST" }, s),

  /** One spoken answer. A fresh Idempotency-Key per clip; one automatic retry on 503 (model or
   * speech provider busy), reusing the key so the server never double-counts the turn. */
  sendVoice: async (s: SessionRef, clip: Blob, questionId?: string | null): Promise<InterviewOut> => {
    const key = crypto.randomUUID();
    const send = () => {
      const form = audioForm(clip, questionId ? { question_id: questionId } : {});
      return request<InterviewOut>(`/sessions/${s.id}/turns`, { method: "POST", body: form, headers: { "Idempotency-Key": key } }, s);
    };
    try {
      return await send();
    } catch (e) {
      // 503 = model/speech busy; TypeError = the connection dropped. Same key, so no double count.
      if ((e instanceof ApiError && e.status === 503) || e instanceof TypeError) return send();
      throw e;
    }
  },

  sendTap: (s: SessionRef, tapValue: string, questionId?: string | null) =>
    request<InterviewOut>(
      `/sessions/${s.id}/turns`,
      {
        method: "POST",
        body: JSON.stringify({ tap_value: tapValue, question_id: questionId ?? null }),
        headers: { "Idempotency-Key": crypto.randomUUID() },
      },
      s,
    ),

  confirmRecap: (s: SessionRef, confirmed: boolean) =>
    request<InterviewOut>(`/sessions/${s.id}/recap/confirm`, { method: "POST", body: JSON.stringify({ confirmed }) }, s),

  useTapMode: (s: SessionRef) =>
    request<InterviewOut>(`/sessions/${s.id}/input-mode`, { method: "POST", body: JSON.stringify({ input_mode: "tap" }) }, s),

  demographics: (s: SessionRef, body: { name: string; age: number; sex: "male" | "female" | "other" }) =>
    request<DemographicsOut>(`/sessions/${s.id}/demographics`, { method: "POST", body: JSON.stringify(body) }, s),
};
