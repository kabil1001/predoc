import { expect, type Page } from "@playwright/test";

/** Reach the interview through feature 001's screens. */
export async function toInterview(page: Page, lang = "hi", opts: { doctor?: string } = {}) {
  await page.goto("/h/city-general");
  await page.getByTestId(`lang-${lang}`).click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("yes").click();
  await page.getByTestId("doctor-search").fill(opts.doctor ?? "Siddarth");
  await expect(page.getByTestId("doctor-row")).toHaveCount(1);
  await page.getByTestId("doctor-row").click();
  await page.getByTestId("yes").click();
  await page.getByTestId("name").fill("Ramesh Kumar");
  await page.getByTestId("next").click();
  await page.getByTestId("age").fill("52");
  await page.getByTestId("next").click();
  await page.getByTestId("sex-male").click();
  await page.getByTestId("yes").click();
}

/**
 * Mocked STT for the browser: `window.MediaRecorder` is replaced (before the page loads) by a
 * fake that, on stop(), hands back a Blob of `{text, lang, confidence}` JSON instead of real
 * recorded audio — the exact shape `src/engine/fakeSpeech.ts`'s `decodeClip()` expects (this is
 * the same JSON-shim trick the scripted live-demo and `ScriptedDemoContext.tsx` use). There is no
 * backend any more, so unlike before this can't be done via network-route interception — it has
 * to replace the recorder itself. `getUserMedia`/`AudioContext` are left alone (Chrome's
 * `--use-fake-device-for-media-stream` flag in playwright.config.ts already makes those harmless),
 * only the recorded bytes change.
 */
export async function scriptSpeech(page: Page, lang: string) {
  await page.addInitScript(() => {
    class FakeMediaRecorder extends EventTarget {
      state: "inactive" | "recording" = "inactive";
      mimeType: string;
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      static isTypeSupported(): boolean {
        return true;
      }
      constructor(_stream: MediaStream, opts?: { mimeType?: string }) {
        super();
        this.mimeType = opts?.mimeType ?? "application/json";
      }
      start(): void {
        this.state = "recording";
      }
      stop(): void {
        if (this.state === "inactive") return;
        this.state = "inactive";
        const payload = (window as unknown as { __nextSpeech?: { text: string; lang: string; confidence: number } }).__nextSpeech
          ?? { text: "", lang: "en", confidence: 0.95 };
        const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
        this.ondataavailable?.({ data: blob });
        this.onstop?.();
      }
    }
    (window as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeMediaRecorder;
  });
  return {
    async say(words: string) {
      const before = await page.getByTestId("caption").textContent();
      await page.evaluate(
        ({ words, lang }) => {
          (window as unknown as { __nextSpeech?: object }).__nextSpeech = { text: words, lang, confidence: 0.95 };
        },
        { words, lang },
      );
      await page.getByTestId("mic").click(); // start (Chrome's fake microphone)
      await expect(page.getByTestId("mic")).toHaveClass(/recording/);
      await page.getByTestId("mic").click({ force: true }); // stop → fake clip → preview shown
      await expect(page.getByTestId("voice-preview-text")).toHaveText(words);
      await page.getByTestId("voice-confirm").click();
      // Wait for the commit to actually land (the preview card is gone) before returning control —
      // without this, a quick next say() can race ahead of this turn's state update (no network
      // round trip to serialize on any more; see src/engine/).
      await expect(page.getByTestId("voice-preview-text")).toHaveCount(0);
      return before;
    },
  };
}
