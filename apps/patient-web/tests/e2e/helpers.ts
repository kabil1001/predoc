import { expect, type Page } from "@playwright/test";

/** Reach the interview through feature 001's screens. */
export async function toInterview(page: Page, lang = "hi", opts: { doctor?: string } = {}) {
  await page.goto("/h/city-general");
  await page.getByTestId(`lang-${lang}`).click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("yes").click();
  await page.getByTestId("doctor-search").fill(opts.doctor ?? "Rao");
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
 * Mocked STT for the browser: every recorded clip sent to /turns is replaced in flight by the JSON
 * the fake speech provider understands, so the real UI → API → pipeline runs with scripted speech.
 */
export function scriptSpeech(page: Page, lang: string) {
  const queue: string[] = [];
  void page.route("**/api/p/sessions/*/turns", async (route) => {
    const req = route.request();
    if (!(req.headers()["content-type"] ?? "").startsWith("multipart/form-data")) return route.continue();
    const text = queue.shift() ?? "";
    const boundary = `----predoc${Date.now()}`;
    const json = JSON.stringify({ text, lang, confidence: 0.95 });
    const body =
      `--${boundary}\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\n` +
      `Content-Type: audio/webm\r\n\r\n${json}\r\n--${boundary}--\r\n`;
    const headers = { ...req.headers(), "content-type": `multipart/form-data; boundary=${boundary}` };
    delete headers["content-length"];
    await route.continue({ postData: body, headers });
  });
  return {
    async say(words: string) {
      queue.push(words);
      const before = await page.getByTestId("caption").textContent();
      const response = page.waitForResponse((r) => r.url().endsWith("/turns") && r.request().method() === "POST");
      await page.getByTestId("mic").click(); // start (Chrome's fake microphone)
      await expect(page.getByTestId("mic")).toHaveClass(/recording/);
      await page.getByTestId("mic").click({ force: true }); // stop → clip sent (button pulses while recording)
      await response;
      return before;
    },
  };
}
