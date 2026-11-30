// Step 1 (FR-002): language tiles, each in its own script with a spoken name. English leads, then
// the hospital's local language, then Hindi. Tap-only before consent (Constitution Article IV).
//
// The welcome line is read in English too: until the patient taps a tile there is nothing to go on
// but a default, and this build opens in English by request (DEFAULT_LANGUAGE in services/prompts).
import { useState } from "react";
import { LanguageTile } from "../components/LanguageTile";
import { Screen, type Voice } from "../components/Screen";
import { api, type HospitalOut, type SessionRef } from "../services/apiClient";
import { DEFAULT_LANGUAGE, greetingOrder, t } from "../services/prompts";

export function Language({ hospital, session, onDone }: { hospital: HospitalOut; session: SessionRef; onDone: (lang: string) => void }) {
  const [busy, setBusy] = useState(false);
  const order = greetingOrder(hospital.local_language).filter((l) => hospital.languages.includes(l));
  const voice: Voice = { lang: DEFAULT_LANGUAGE, baseUrl: hospital.prompt_audio_base_url };

  // The scripted demo is deliberately not told about this tap. It has no language of its own to
  // keep in sync any more: it serves whichever language the session is in, looked up per step at
  // render time. That silent-no-op sync is exactly what used to leave a Tamil UI reading from the
  // Hindi script.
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
    <Screen voice={voice} session={session} promptId="welcome" caption={t(DEFAULT_LANGUAGE, "welcome")}>
      <h1 className="hospital-name">{hospital.name}</h1>
      <div className="lang-grid" aria-busy={busy}>
        {order.map((l) => (
          <LanguageTile key={l} lang={l} onPick={() => void pick(l)} />
        ))}
      </div>
    </Screen>
  );
}
