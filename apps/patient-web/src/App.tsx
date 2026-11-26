// Routes:  /h/{slug}  = the hospital QR code: every visit creates a new session (FR-001, FR-010)
//          /s/{id}    = resume a session on this device (token kept in localStorage)
// The screen shown is derived from the server's session status, so a reload always resumes.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Voice } from "./components/Screen";
import { Consent } from "./pages/Consent";
import { DeadEnd, type DeadEndKind } from "./pages/DeadEnd";
import { Demographics } from "./pages/Demographics";
import { DoctorPicker } from "./pages/DoctorPicker";
import { Language } from "./pages/Language";
import { Ready } from "./pages/Ready";
import { SpeakerRole } from "./pages/SpeakerRole";
import { ApiError, api, loadSession, type HospitalOut, type SessionOut, type SessionRef } from "./services/apiClient";
import { t } from "./services/prompts";

type View =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "dead-end"; which: DeadEndKind; lang?: string }
  | { kind: "flow"; session: SessionRef; hospital: HospitalOut; state: SessionOut };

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

  useEffect(() => {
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
        const ref = loadSession(key);
        if (!ref) return setView({ kind: "dead-end", which: "invalid_qr" });
        await refresh(ref);
      } else {
        setView({ kind: "dead-end", which: "invalid_qr" });
      }
    })();
  }, [refresh]);

  const lang = view.kind === "flow" ? view.state.language ?? view.hospital.local_language : (view.kind === "dead-end" && view.lang) || "hi";
  const baseUrl = view.kind === "flow" ? view.hospital.prompt_audio_base_url : undefined;
  const voice: Voice = useMemo(() => ({ lang, baseUrl }), [lang, baseUrl]);
  const onUnknown = useCallback(() => setView({ kind: "dead-end", which: "desk_message", lang }), [lang]);

  if (view.kind === "loading") return <main className="screen loading" aria-busy="true" />;
  if (view.kind === "error") return <main className="screen"><p className="caption">{t(lang, "something_wrong")}</p></main>;
  if (view.kind === "dead-end") return <DeadEnd voice={voice} kind={view.which} />;

  const { session, hospital, state } = view;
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
      return <Ready voice={voice} />;
    case "DECLINED":
      return <DeadEnd voice={voice} kind={state.next_prompt_id === "needs_guardian" ? "needs_guardian" : "see_doctor_as_usual"} />;
    default:
      return <DeadEnd voice={voice} kind="session_expired" />;
  }
}
