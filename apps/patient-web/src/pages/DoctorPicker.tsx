// Step 4 (FR-012–FR-017): searchable list (name · department · room), voice match (transcribed
// and shown for confirmation before it's matched — Retry re-records, nothing committed until
// Confirm) with the top 3 as big buttons and the best read aloud, read-back confirmation, and
// "I don't know".
import { useEffect, useState } from "react";
import { BigButton } from "../components/BigButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DoctorSearchResult } from "../components/DoctorSearchResult";
import { MicButton } from "../components/MicButton";
import { ScriptedCaptureBox } from "../components/ScriptedCaptureBox";
import { Screen, type Voice } from "../components/Screen";
import { VoicePreviewCard } from "../components/VoicePreview";
import { HelpIcon } from "../components/icons";
import { api, type DoctorOut, type SessionRef } from "../services/apiClient";
import { t } from "../services/prompts";
import { useVoiceAnswer } from "../services/useVoiceAnswer";

export function DoctorPicker(props: {
  voice: Voice;
  session: SessionRef;
  onConfirmed: () => void;
  onUnknown: () => void;
}) {
  const { voice, session } = props;
  const lang = voice.lang;
  const [q, setQ] = useState("");
  const [doctors, setDoctors] = useState<DoctorOut[]>([]);
  const [voiceHits, setVoiceHits] = useState<DoctorOut[] | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [chosen, setChosen] = useState<DoctorOut | null>(null);
  const { onUnknown } = props;

  useEffect(() => {
    const handle = setTimeout(async () => {
      const out = await api.doctors(session, q);
      if (out.eligible_count === 0) return onUnknown(); // FR-017: same dead-end as "I don't know"
      setDoctors(out.doctors);
    }, q ? 250 : 0);
    return () => clearTimeout(handle);
  }, [q, session, onUnknown]);

  const va = useVoiceAnswer<void>({
    session,
    stepKey: "doctor",
    lang,
    commit: async (clip) => {
      const { matches } = await api.voiceMatch(session, clip);
      setNotFound(matches.length === 0);
      // Scripted demo only: a single match needs no further read-back confirmation — the patient
      // already confirmed "you said: Siddarth" a moment ago, so asking "Dr. Siddarth Menon?" again
      // after is one confirmation too many. The real app keeps the full read-back-and-confirm
      // step always (FR-014) — voice match can genuinely be wrong, and picking the wrong doctor
      // sends a stranger's intake to them, so that safety net stays for real patients.
      if (va.scripted && matches.length === 1) {
        await api.confirmDoctor(session, matches[0].doctor_id);
        props.onConfirmed();
        return;
      }
      setVoiceHits(matches.length ? matches : null);
    },
  });

  const confirm = async () => {
    if (!chosen) return;
    await api.confirmDoctor(session, chosen.doctor_id);
    props.onConfirmed();
  };

  const pick = async (d: DoctorOut) => {
    if (va.scripted) {
      // Same reasoning as the single-match fast path above: picking a name off the list is
      // already the confirmation, no need for a second "Dr. X?" Yes/No right after it.
      await api.confirmDoctor(session, d.doctor_id);
      props.onConfirmed();
      return;
    }
    setChosen(d);
  };

  if (chosen) {
    const caption = t(lang, "doctor_confirm", { doctor: chosen.full_name, room: chosen.room_no ?? "—" });
    return (
      <Screen voice={voice} session={session} caption={caption}>
        <ConfirmDialog lang={lang} onYes={() => void confirm()} onNo={() => setChosen(null)} />
      </Screen>
    );
  }

  const capturing = Boolean(va.preview) || (va.scripted && va.phase !== "idle");
  const caption = notFound ? t(lang, "doctor_not_found") : voiceHits ? `${voiceHits[0].full_name}?` : t(lang, "doctor_question");
  return (
    <Screen voice={voice} session={session} promptId={voiceHits || notFound ? undefined : "doctor_question"} caption={caption}>
      {voiceHits ? (
        <div className="voice-hits" data-testid="voice-hits">
          {voiceHits.map((d) => (
            <BigButton key={d.doctor_id} tone="primary" onClick={() => void pick(d)}>
              {d.full_name}
              {d.room_no ? ` · ${t(lang, "room")} ${d.room_no}` : ""}
            </BigButton>
          ))}
        </div>
      ) : null}
      {!voiceHits && (
        va.scripted ? (
          <ScriptedCaptureBox
            lang={lang}
            phase={va.phase}
            text={va.preview?.text}
            busy={va.busy}
            onStart={() => void va.runScripted()}
            onConfirm={() => void va.confirm()}
            onRetry={va.retry}
          />
        ) : va.preview ? (
          <VoicePreviewCard lang={lang} text={va.preview.text} busy={va.busy} onConfirm={() => void va.confirm()} onRetry={va.retry} />
        ) : (
          <MicButton lang={lang} onClip={va.onClip} busy={va.busy} />
        )
      )}
      {/* The prompt says "say the doctor's name, or choose below", so the list has to actually be
          below — it used to hide behind a "type name instead" link, and was suppressed entirely in
          the scripted demo, leaving that sentence pointing at nothing.

          Showing it in scripted mode is safe now. The original worry was that a stray tap here
          would pick a doctor without consuming the script's "doctor" line and so shift every later
          answer; that was true when the script was a flat array walked by one shared counter, but
          lines are keyed by step now (see ScriptedDemoContext), so an unconsumed line shifts
          nothing. "I don't know" stays hidden in the demo: it leaves the journey altogether. */}
      {!voiceHits && !capturing ? (
        <div className="doctor-choose">
          <p className="doctor-choose-label">{t(lang, "or_choose_doctor")}</p>
          <input
            className={`search ${notFound ? "attention" : ""}`}
            type="search"
            value={q}
            placeholder={t(lang, "search_placeholder")}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t(lang, "search_placeholder")}
            data-testid="doctor-search"
          />
          <div className="doctor-list" data-testid="doctor-list">
            {doctors.map((d) => (
              <DoctorSearchResult key={d.doctor_id} doctor={d} lang={lang} onPick={() => void pick(d)} />
            ))}
          </div>
        </div>
      ) : null}
      {!capturing && !va.scripted && (
        <BigButton tone="neutral" onClick={props.onUnknown} data-testid="dont-know">
          <HelpIcon size={20} /> {t(lang, "dont_know")}
        </BigButton>
      )}
    </Screen>
  );
}
