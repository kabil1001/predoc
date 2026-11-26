// Step 4 (FR-012–FR-017): searchable list (name · department · room), voice match with the
// top 3 as big buttons and the best read aloud, read-back confirmation, and "I don't know".
import { useCallback, useEffect, useState } from "react";
import { BigButton } from "../components/BigButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DoctorSearchResult } from "../components/DoctorSearchResult";
import { MicButton } from "../components/MicButton";
import { Screen, type Voice } from "../components/Screen";
import { api, type DoctorOut, type SessionRef } from "../services/apiClient";
import { t } from "../services/prompts";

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
  const [busy, setBusy] = useState(false);
  const { onUnknown } = props;

  useEffect(() => {
    const handle = setTimeout(async () => {
      const out = await api.doctors(session, q);
      if (out.eligible_count === 0) return onUnknown(); // FR-017: same dead-end as "I don't know"
      setDoctors(out.doctors);
    }, q ? 250 : 0);
    return () => clearTimeout(handle);
  }, [q, session, onUnknown]);

  const onClip = useCallback(
    async (clip: Blob) => {
      setBusy(true);
      try {
        const { matches } = await api.voiceMatch(session, clip);
        setNotFound(matches.length === 0);
        setVoiceHits(matches.length ? matches : null);
      } finally {
        setBusy(false);
      }
    },
    [session],
  );

  const confirm = async () => {
    if (!chosen) return;
    await api.confirmDoctor(session, chosen.doctor_id);
    props.onConfirmed();
  };

  if (chosen) {
    const caption = t(lang, "doctor_confirm", { doctor: chosen.full_name, room: chosen.room_no ?? "—" });
    return (
      <Screen voice={voice} caption={caption}>
        <ConfirmDialog lang={lang} onYes={() => void confirm()} onNo={() => setChosen(null)} />
      </Screen>
    );
  }

  const caption = notFound ? t(lang, "doctor_not_found") : voiceHits ? `${voiceHits[0].full_name}?` : t(lang, "doctor_question");
  return (
    <Screen voice={voice} promptId={voiceHits || notFound ? undefined : "doctor_question"} caption={caption}>
      {voiceHits ? (
        <div className="voice-hits" data-testid="voice-hits">
          {voiceHits.map((d) => (
            <BigButton key={d.doctor_id} tone="primary" onClick={() => setChosen(d)}>
              {d.full_name}
              {d.room_no ? ` · ${t(lang, "room")} ${d.room_no}` : ""}
            </BigButton>
          ))}
        </div>
      ) : null}
      <MicButton lang={lang} onClip={(c) => void onClip(c)} busy={busy} />
      <input
        className={`search ${notFound ? "attention" : ""}`}
        type="search"
        value={q}
        placeholder={t(lang, "search_placeholder")}
        onChange={(e) => setQ(e.target.value)}
        aria-label={t(lang, "search_placeholder")}
        data-testid="doctor-search"
      />
      <div className="doctor-list">
        {doctors.map((d) => (
          <DoctorSearchResult key={d.doctor_id} doctor={d} lang={lang} onPick={() => setChosen(d)} />
        ))}
      </div>
      <BigButton onClick={props.onUnknown} data-testid="dont-know">🤷 {t(lang, "dont_know")}</BigButton>
    </Screen>
  );
}
