// Plays a fixed prompt: the pre-synthesised clip if deployed (§6.3), otherwise the browser's
// own speech synthesis so local dev and missing clips still speak.
let current: HTMLAudioElement | null = null;

const BCP47: Record<string, string> = {
  en: "en-IN", hi: "hi-IN", bn: "bn-IN", mr: "mr-IN", te: "te-IN", ta: "ta-IN",
  gu: "gu-IN", kn: "kn-IN", ml: "ml-IN", pa: "pa-IN", od: "or-IN",
};

export function stopSpeaking(): void {
  current?.pause();
  current = null;
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

function speakWithBrowser(text: string, lang: string): Promise<void> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = BCP47[lang] ?? "en-IN";
    u.rate = 0.9; // slow and clear (prototype §3, general rules)
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

export async function speak(opts: {
  baseUrl?: string;
  lang: string;
  promptId?: string;
  text: string;
  audioBase64?: string | null;
}): Promise<void> {
  stopSpeaking();
  const src = opts.audioBase64
    ? `data:audio/mpeg;base64,${opts.audioBase64}`
    : opts.baseUrl && opts.promptId
      ? `${opts.baseUrl}/${opts.lang}/${opts.promptId}.mp3`
      : null;
  if (src) {
    const audio = new Audio(src);
    current = audio;
    try {
      await audio.play();
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
      });
      return;
    } catch {
      /* clip missing or autoplay blocked: fall back */
    }
  }
  await speakWithBrowser(opts.text, opts.lang);
}
