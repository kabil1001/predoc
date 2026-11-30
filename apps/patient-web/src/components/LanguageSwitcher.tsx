// Persistent language control, rendered on every screen via Screen.tsx. Changing language
// reloads the page (this app's screens already always resume from server state, so a reload is
// the simplest correct way to re-render the current question in the new language — see App.tsx's
// own "/s/{id}" resume path).
import { useState } from "react";
import { NATIVE_NAMES, OFFERED_LANGUAGES } from "../services/prompts";
import { api, type SessionRef } from "../services/apiClient";
import { GlobeIcon } from "./icons";

export function LanguageSwitcher({ session, current }: { session: SessionRef; current: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const pick = async (lang: string) => {
    if (lang === current || busy) return setOpen(false);
    setBusy(true);
    try {
      await api.setLanguage(session, lang);
      window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lang-switcher">
      <button className="lang-switcher-toggle" onClick={() => setOpen((o) => !o)} aria-label="Change language" data-testid="lang-switcher-toggle">
        <GlobeIcon /> {NATIVE_NAMES[current as keyof typeof NATIVE_NAMES] ?? current}
      </button>
      {open && (
        <div className="lang-switcher-menu" data-testid="lang-switcher-menu">
          {OFFERED_LANGUAGES.map((l) => (
            <button key={l} className={l === current ? "current" : ""} onClick={() => void pick(l)} data-testid={`lang-switch-${l}`}>
              {NATIVE_NAMES[l]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
