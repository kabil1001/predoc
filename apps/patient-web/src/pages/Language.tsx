// Step 1 (FR-002): 11 language tiles, each in its own script with a spoken name; the hospital's
// local language, Hindi and English first. Tap-only before consent (Constitution Article IV).
import { useState } from "react";
import { LanguageTile } from "../components/LanguageTile";
import { Screen, type Voice } from "../components/Screen";
import { api, type HospitalOut, type SessionRef } from "../services/apiClient";
import { greetingOrder, t } from "../services/prompts";

export function Language({ hospital, session, onDone }: { hospital: HospitalOut; session: SessionRef; onDone: (lang: string) => void }) {
  const [busy, setBusy] = useState(false);
  const order = greetingOrder(hospital.local_language).filter((l) => hospital.languages.includes(l));
  const voice: Voice = { lang: hospital.local_language, baseUrl: hospital.prompt_audio_base_url };

  const pick = async (lang: string) => {
    setBusy(true);
    try {
      await api.setLanguage(session, lang);
      onDone(lang);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen voice={voice} promptId="welcome" caption={t(hospital.local_language, "welcome")}>
      <h1 className="hospital-name">{hospital.name}</h1>
      <p className="hint">{order.slice(0, 3).map((l) => t(l, "choose_language")).join(" · ")}</p>
      <div className="lang-grid" aria-busy={busy}>
        {order.map((l) => (
          <LanguageTile key={l} lang={l} onPick={() => void pick(l)} />
        ))}
      </div>
    </Screen>
  );
}
