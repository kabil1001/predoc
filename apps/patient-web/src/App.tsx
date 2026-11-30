// Routes:  /h/{slug}  = the hospital QR code: every visit creates a new session (FR-001, FR-010)
//          /s/{id}    = resume a session on this device (token kept in localStorage)
// The screen shown is derived from the server's session status, so a reload always resumes.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Voice } from "./components/Screen";
import { Consent } from "./pages/Consent";
import { DeadEnd, type DeadEndKind } from "./pages/DeadEnd";
import { Demographics } from "./pages/Demographics";
import { DoctorPicker } from "./pages/DoctorPicker";
import { Language } from "./pages/Language";
import { InterviewPage } from "./pages/Interview/InterviewPage";
import { RecapPage } from "./pages/Recap/RecapPage";
import { TokenPage, loadToken, saveToken } from "./pages/Token/TokenPage";
import { SpeakerRole } from "./pages/SpeakerRole";
import {
  ApiError,
  api,
  loadSession,
  type HospitalOut,
  type InterviewOut,
  type SessionOut,
  type SessionRef,
} from "./services/apiClient";
import { DEFAULT_LANGUAGE, t } from "./services/prompts";

type View =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "dead-end"; which: DeadEndKind; lang?: string }
  | { kind: "token"; token: string; caption: string; audio?: string | null; lang: string }
  | { kind: "flow"; session: SessionRef; hospital: HospitalOut; state: SessionOut; live?: InterviewOut };

function navigate(path: string): void {
  window.history.replaceState(null, "", path);
}

export function App() {
  const [view, setView] = useState<View>({ kind: "loading" });

  const refresh = useCallback(async (ref: SessionRef, hospital?: HospitalOut) => {
    try {
      const [h, state] = await Promise.all([hospital ? Promise.resolve(hospital) : api.hospital(ref.slug), api.session(ref)]);
      setView({ kind: "flow", session: ref, hospital: h, state });
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) return setView({ kind: "dead-end", which: "session_expired" });
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return setView({ kind: "dead-end", which: "invalid_qr" });
      setView({ kind: "error" });
    }
  }, []);

  const booted = useRef(false);
  useEffect(() => {
    // Exactly once per page load: a second run would create a second session (FR-010 says one per scan).
    if (booted.current) return;
    booted.current = true;
    const [, kind, key] = window.location.pathname.split("/");
    (async () => {
      if (kind === "h" && key) {
        try {
          const hospital = await api.hospital(key);
          const ref = await api.createSession(key);
          navigate(`/s/${ref.id}`);
          await refresh(ref, hospital);
        } catch {
          setView({ kind: "dead-end", which: "invalid_qr" });
        }
      } else if (kind === "s" && key) {
        // FR-019: a token saved today shows instantly, with no network request.
        const saved = loadToken(key);
        if (saved) {
          setView({ kind: "token", token: saved.token, caption: saved.caption, lang: saved.lang });
          return;
        }
        const ref = loadSession(key);
        if (!ref) return setView({ kind: "dead-end", which: "invalid_qr" });
        await refresh(ref);
      } else {
        setView({ kind: "dead-end", which: "invalid_qr" });
      }
    })();
  }, [refresh]);

  // Before the patient picks a language there is nothing to go on but the default, which this
  // build keeps as English (DEFAULT_LANGUAGE) rather than the hospital's local language.
  const lang =
    view.kind === "flow" ? view.state.language ?? DEFAULT_LANGUAGE
    : view.kind === "token" ? view.lang
    : (view.kind === "dead-end" && view.lang) || DEFAULT_LANGUAGE;
  const baseUrl = view.kind === "flow" ? view.hospital.prompt_audio_base_url : undefined;
  const voice: Voice = useMemo(() => ({ lang, baseUrl }), [lang, baseUrl]);
  const onUnknown = useCallback(() => setView({ kind: "dead-end", which: "desk_message", lang }), [lang]);

  if (view.kind === "loading") return <main className="screen loading" aria-busy="true" />;
  if (view.kind === "error") return <main className="screen"><p className="caption">{t(lang, "something_wrong")}</p></main>;
  if (view.kind === "dead-end") return <DeadEnd voice={voice} kind={view.which} />;
  if (view.kind === "token") return <TokenPage lang={lang} token={view.token} caption={view.caption} audioBase64={view.audio} />;

  const { session, hospital, state } = view;
  const live: InterviewOut =
    view.live ?? ({ ...state, prompt: state.prompt, recap: state.recap } as unknown as InterviewOut);
  const onInterview = (out: InterviewOut) => {
    if (out.status === "COMPLETE" && out.token) {
      saveToken(session.id, out.token, out.token_caption ?? out.token, lang);
      setView({ kind: "token", token: out.token, caption: out.token_caption ?? out.token, audio: out.token_audio_base64, lang });
      return;
    }
    setView({ ...view, state: { ...state, status: out.status }, live: out });
  };
  const again = () => void refresh(session, hospital);
  const speaker = { role: state.speaker_role as "patient" | "caregiver" | null, relation: state.caregiver_relation };

  switch (state.status) {
    case "STARTED":
      return <Language hospital={hospital} session={session} onDone={again} />;
    case "LANGUAGE":
      return <SpeakerRole voice={voice} session={session} onDone={again} />;
    case "SPEAKER_ROLE":
      return <Consent voice={voice} session={session} onDone={again} />;
    case "CONSENT":
      return <DoctorPicker voice={voice} session={session} onConfirmed={again} onUnknown={onUnknown} />;
    case "DOCTOR_SELECT":
      return <Demographics voice={voice} session={session} speaker={speaker} onDone={again} />;
    case "DEMOGRAPHICS":
      return <StartInterview session={session} onStarted={onInterview} />;
    case "INTERVIEW":
      return (
        <InterviewPage
          key={live.prompt?.question_id === "correction" ? "correction" : "interview"}
          voice={voice}
          session={session}
          initial={live}
          onStatus={onInterview}
          onRefresh={again}
        />
      );
    case "RECAP":
      return <RecapPage voice={voice} session={session} recap={live.recap} onStatus={onInterview} />;
    case "COMPLETE":
      return live.token ? (
        <TokenPage lang={lang} token={live.token} caption={live.token_caption ?? live.token} audioBase64={live.token_audio_base64} />
      ) : null;
    case "ABANDONED":
      return <DeadEnd voice={voice} kind="session_ended" />;
    case "DECLINED":
      return <DeadEnd voice={voice} kind={state.next_prompt_id === "needs_guardian" ? "needs_guardian" : "see_doctor_as_usual"} />;
    default:
      return <DeadEnd voice={voice} kind="session_expired" />;
  }
}

// DEMOGRAPHICS → INTERVIEW handoff (feature 002 T036): start once, then hand the first prompt over.
function StartInterview({ session, onStarted }: { session: SessionRef; onStarted: (out: InterviewOut) => void }) {
  const started = useRef(false);
  const latest = useRef(onStarted);
  latest.current = onStarted;
  useEffect(() => {
    if (started.current) return; // StrictMode double-mount / re-renders: start exactly once
    started.current = true;
    void api.startInterview(session).then((out) => latest.current(out));
  }, [session]);
  return <main className="screen loading" aria-busy="true" />;
}
