// FR-019: the token, very large, kept on this device for the day so reopening the page shows it
// without a network request. The spoken readout is available on demand via the listen button
// (FR-002) rather than played automatically.
import { SpeakerIcon } from "../../components/icons";
import { speak } from "../../services/audio";
import { DEFAULT_LANGUAGE, t } from "../../services/prompts";

const KEY = (sessionId: string) => `predoc.token.${sessionId}`;

export function saveToken(sessionId: string, token: string, caption: string, lang: string): void {
  try {
    localStorage.setItem(KEY(sessionId), JSON.stringify({ token, caption, lang, day: new Date().toDateString() }));
  } catch {
    /* storage blocked: the server still returns the token on reopen */
  }
}

export function loadToken(sessionId: string): { token: string; caption: string; lang: string } | null {
  try {
    const raw = localStorage.getItem(KEY(sessionId));
    if (!raw) return null;
    const v = JSON.parse(raw) as { token: string; caption: string; lang?: string; day: string };
    return v.day === new Date().toDateString() ? { ...v, lang: v.lang ?? DEFAULT_LANGUAGE } : null;
  } catch {
    return null;
  }
}

export function TokenPage({ lang, token, caption, audioBase64 }: { lang: string; token: string; caption: string; audioBase64?: string | null }) {
  return (
    <main className="screen token-screen">
      <p className="token-label">{t(lang, "your_token")}</p>
      <p className="token" data-testid="token">{token}</p>
      <p className="caption">{caption}</p>
      <button className="replay" onClick={() => void speak({ lang, text: caption, audioBase64 })} data-testid="listen">
        <SpeakerIcon /> {t(lang, "listen")}
      </button>
    </main>
  );
}
