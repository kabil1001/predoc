// Feature 002, no speech recognition on the device (T056, quickstart J): the whole interview is
// answered by tapping while prompts still play, and it still ends with a token.
import { expect, test } from "@playwright/test";
import { toInterview } from "./helpers";

test("no microphone: tap mode end to end", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    // @ts-expect-error simulate a browser without MediaRecorder
    delete window.MediaRecorder;
  });
  await toInterview(page, "en", { doctor: "Mehta" });
  await expect(page.getByTestId("tap-options")).toBeVisible();
  await expect(page.getByTestId("mic")).toHaveCount(0);

  await page.getByTestId("tap-symptom:fever").click();
  await expect(page.getByTestId("caption")).toHaveText("Since when have you had this?");
  for (let i = 0; i < 25 && !(await page.getByTestId("recap").isVisible()); i++) {
    const opts = page.getByTestId("tap-options").locator("button");
    await expect(opts.first()).toBeVisible();
    const no = page.getByTestId("tap-no");
    const skip = page.getByTestId("tap-skip");
    if (await no.isVisible()) await no.click();
    else if (await skip.isVisible()) await skip.click();
    else await opts.first().click();
    // No backend round trip any more (src/engine/): wait for whichever screen comes next.
    await expect(page.getByTestId("recap").or(page.getByTestId("tap-options"))).toBeVisible();
  }
  await expect(page.getByTestId("recap")).toBeVisible();
  await expect(page.getByTestId("caption")).toContainText("Fever");
  await page.getByTestId("recap-confirm").click();
  await expect(page.getByTestId("token")).toHaveText(/^\d{3}$/);
});
