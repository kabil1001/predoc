// FR-019: the token, very large, read aloud twice, and kept on this device for the day so
// reopening the page shows it without a network request.
import { useEffect } from "react";
import { SafetyBanner } from "../../components/SafetyBanner";
import { speak } from "../../services/audio";
import { t } from "../../services/prompts";

const KEY = (sessionId: string) => `predoc.token.${sessionId}`;

export function saveToken(sessionId: string, token: string, caption: string): void {
  try {
    localStorage.setItem(KEY(sessionId), JSON.stringify({ token, caption, day: new Date().toDateString() }));
  } catch {
    /* storage blocked: the server still returns the token on reopen */
  }
}

export function loadToken(sessionId: string): { token: string; caption: string } | null {
  try {
    const raw = localStorage.getItem(KEY(sessionId));
    if (!raw) return null;
    const v = JSON.parse(raw) as { token: string; caption: string; day: string };
    return v.day === new Date().toDateString() ? v : null;
  } catch {
    return null;
  }
}

export function TokenPage({ lang, token, caption, audioBase64 }: { lang: string; token: string; caption: string; audioBase64?: string | null }) {
  useEffect(() => {
    void (async () => {
      await speak({ lang, text: caption, audioBase64 });
      await speak({ lang, text: caption, audioBase64 });
    })();
  }, [lang, caption, audioBase64]);
  return (
    <main className="screen token-screen">
      <SafetyBanner lang={lang} />
      <p className="token-label">{t(lang, "your_token")}</p>
      <p className="token" data-testid="token">{token}</p>
      <p className="caption">{caption}</p>
    </main>
  );
}
