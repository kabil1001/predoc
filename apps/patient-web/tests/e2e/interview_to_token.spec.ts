// Feature 002 end to end (T056, quickstart A + K): Hinglish interview → recap → submit → token
// shown, then still shown after a reload.
//
// The recap correction step this used to drive is gone: the "Change something" button was removed
// from the recap by request, so Submit is the only action there. The engine still implements the
// correction turn (DemoSession.confirmRecap(false)), it is simply unreachable from the UI.
import { expect, test } from "@playwright/test";
import { scriptSpeech, toInterview } from "./helpers";

test("Hinglish interview to token, submitted from the recap", async ({ page }) => {
  const speech = await scriptSpeech(page, "hi");
  await toInterview(page, "hi");
  await expect(page.getByTestId("caption")).toHaveText("बताइए, आज आप किस तकलीफ़ के लिए आए हैं?");

  await speech.say("do din se bukhar hai aur seene mein dard bhi hai");
  // Most important symptom first (FR-013): chest pain follow-ups, in Hindi.
  await expect(page.getByTestId("caption")).toHaveText("यह तकलीफ़ कब से है?");

  // Diagnosis question mid-interview → fixed line, same question again (FR-010).
  await speech.say("mujhe kya bimari hai?");
  await expect(page.getByTestId("caption")).toContainText("डॉक्टर आपको समझाएँगे");
  await expect(page.getByTestId("caption")).toContainText("यह तकलीफ़ कब से है?");

  // "I don't know" to everything else, until the recap (FR-009, FR-011).
  for (let i = 0; i < 25 && !(await page.getByTestId("recap").isVisible()); i++) {
    await speech.say("पता नहीं");
  }
  await expect(page.getByTestId("recap")).toBeVisible();
  await expect(page.getByTestId("caption")).toContainText("सीने में दर्द");

  // Submit is the only action on the recap — nothing else to tap.
  await expect(page.getByTestId("recap").getByRole("button")).toHaveCount(1);

  await page.getByTestId("recap-confirm").click();
  await expect(page.getByTestId("token")).toHaveText(/^\d{3}$/);
  const token = await page.getByTestId("token").textContent();

  // FR-019: still there after reopening the page the same day.
  await page.reload();
  await expect(page.getByTestId("token")).toHaveText(token!);
});
