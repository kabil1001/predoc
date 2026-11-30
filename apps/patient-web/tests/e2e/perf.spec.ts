// T069 (SC-003, NFR-10): on a throttled "slow 3G-class" mobile connection, the intake page is
// usable within 5 s, and one complete intake (tap mode, so no audio upload noise) moves ≤ 5 MB.
// Uses the production build; fonts come from Google Fonts as in production.
import { expect, test } from "@playwright/test";
import { PREVIEW_PORT } from "../../playwright.config";

const BASE = `http://127.0.0.1:${PREVIEW_PORT}`;

test("3G: page ready ≤ 5 s and a full intake ≤ 5 MB", async ({ page, context }) => {
  test.setTimeout(180_000);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  // ~1.6 Mbps down / 750 kbps up, 150 ms RTT (Chrome's "Fast 3G"-class profile for a mid-range phone).
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8,
  });
  let bytes = 0;
  cdp.on("Network.loadingFinished", (e) => (bytes += e.encodedDataLength));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    // @ts-expect-error tap mode keeps the run deterministic
    delete window.MediaRecorder;
  });

  const t0 = Date.now();
  await page.goto(`${BASE}/h/city-general`);
  await expect(page.getByTestId("lang-en")).toBeVisible();
  const readyMs = Date.now() - t0;

  await page.getByTestId("lang-en").click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("yes").click();
  await page.getByTestId("doctor-search").fill("Siddarth");
  await expect(page.getByTestId("doctor-row")).toHaveCount(1);
  await page.getByTestId("doctor-row").click();
  await page.getByTestId("yes").click();
  await page.getByTestId("name").fill("Asha");
  await page.getByTestId("next").click();
  await page.getByTestId("age").fill("40");
  await page.getByTestId("next").click();
  await page.getByTestId("sex-female").click();
  await page.getByTestId("yes").click();
  await page.getByTestId("tap-symptom:headache").click();
  for (let i = 0; i < 25 && !(await page.getByTestId("recap").isVisible()); i++) {
    await expect(page.getByTestId("tap-options").locator("button").first()).toBeVisible();
    const no = page.getByTestId("tap-no");
    const skip = page.getByTestId("tap-skip");
    if (await no.isVisible()) await no.click();
    else if (await skip.isVisible()) await skip.click();
    else await page.getByTestId("tap-options").locator("button").first().click();
    // No backend round trip any more (src/engine/): wait for whichever screen comes next.
    await expect(page.getByTestId("recap").or(page.getByTestId("tap-options"))).toBeVisible();
  }
  await page.getByTestId("recap-confirm").click();
  await expect(page.getByTestId("token")).toBeVisible();

  console.log(`PERF ready_ms=${readyMs} total_bytes=${bytes}`);
  expect(readyMs).toBeLessThanOrEqual(5000);
  expect(bytes).toBeLessThanOrEqual(5 * 1024 * 1024);
});
