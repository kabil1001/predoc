// Feature 001 end to end (T059) and the microphone-before-consent audit (T060, Article IV).
import { expect, test, type Page } from "@playwright/test";

// Count every microphone request the page makes.
async function instrumentMic(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __micRequests: number };
    w.__micRequests = 0;
    const md = navigator.mediaDevices;
    if (md?.getUserMedia) {
      const orig = md.getUserMedia.bind(md);
      md.getUserMedia = (c) => {
        w.__micRequests += 1;
        return orig(c);
      };
    }
  });
}
const micRequests = (page: Page) => page.evaluate(() => (window as unknown as { __micRequests: number }).__micRequests);

test("QR → language → speaker → consent → doctor → demographics, mic only after consent", async ({ page }) => {
  await instrumentMic(page);
  await page.goto("/h/city-general");

  // No login, a new session, safety line visible (FR-001, FR-011).
  await expect(page).toHaveURL(/\/s\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("safety-banner")).toBeVisible();
  await page.getByTestId("lang-hi").click();

  await expect(page.getByTestId("caption")).toContainText("मरीज़");
  await page.getByTestId("speaker-myself").click();

  // Consent plays in Hindi; nothing has asked for the microphone yet.
  await expect(page.getByTestId("caption")).toContainText("6 महीने");
  await expect(page.getByTestId("safety-banner")).toBeVisible();
  expect(await micRequests(page)).toBe(0);
  await page.getByTestId("yes").click();

  // Doctor picker: typed search, read-back confirmation (FR-012, FR-014).
  await page.getByTestId("doctor-search").fill("meh");
  await expect(page.getByTestId("doctor-row")).toHaveCount(1);
  await expect(page.getByTestId("doctor-row")).toContainText("Dr. Rajesh Mehta");
  await expect(page.getByTestId("doctor-row")).toContainText("कमरा 14");
  await page.getByTestId("doctor-row").click();
  await expect(page.getByTestId("caption")).toContainText("Dr. Rajesh Mehta");
  await page.getByTestId("yes").click();

  // Mic exists from here on, and requests permission only when tapped.
  expect(await micRequests(page)).toBe(0);
  await page.getByTestId("mic").click();
  await expect.poll(() => micRequests(page)).toBe(1);
  await page.getByTestId("mic").click(); // stop

  // Demographics via the fallback controls (FR-008).
  await expect(page.getByTestId("caption")).toContainText("आपका नाम");
  await page.getByTestId("name").fill("Ramesh Kumar");
  await page.getByTestId("next").click();
  await page.getByTestId("age").fill("52");
  await page.getByTestId("next").click();
  await page.getByTestId("sex-male").click();
  await expect(page.getByTestId("caption")).toContainText("Ramesh Kumar, 52 साल");
  await page.getByTestId("yes").click();
  // Handed over to feature 002's interview: the opening question in Hindi.
  await expect(page.getByTestId("caption")).toHaveText("बताइए, आज आप किस तकलीफ़ के लिए आए हैं?");

  // Reload resumes at the same place (FR-009 / INT-FR-012).
  await page.reload();
  await expect(page.getByTestId("caption")).toHaveText("बताइए, आज आप किस तकलीफ़ के लिए आए हैं?");
});

test("declining consent ends with 'see the doctor as usual' and no mic request", async ({ page }) => {
  await instrumentMic(page);
  await page.goto("/h/city-general");
  await page.getByTestId("lang-en").click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("no").click();
  await expect(page.getByTestId("dead-end-see_doctor_as_usual")).toBeVisible();
  await expect(page.getByTestId("caption")).toContainText("see the doctor as usual");
  expect(await micRequests(page)).toBe(0);
});

test("caregiver path addresses questions to the caregiver (FR-006, T055)", async ({ page }) => {
  await page.goto("/h/city-general");
  await page.getByTestId("lang-en").click();
  await page.getByTestId("speaker-other").click();
  await page.getByTestId("relation-mother").click();
  await page.getByTestId("yes").click();
  await page.getByTestId("doctor-search").fill("Rao");
  await expect(page.getByTestId("doctor-row")).toHaveCount(1);
  await page.getByTestId("doctor-row").click();
  await page.getByTestId("yes").click();
  await expect(page.getByTestId("caption")).toHaveText("What is the patient's name?");
});

test("'I don't know' sends the patient to the registration desk (FR-016)", async ({ page }) => {
  await page.goto("/h/city-general");
  await page.getByTestId("lang-ta").click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("yes").click();
  await page.getByTestId("dont-know").click();
  await expect(page.getByTestId("dead-end-desk_message")).toBeVisible();
  await expect(page.getByTestId("caption")).toContainText("QR");
});

test("no one can answer for the patient (FR-007)", async ({ page }) => {
  await page.goto("/h/city-general");
  await page.getByTestId("lang-en").click();
  await page.getByTestId("no-caregiver").click();
  await expect(page.getByTestId("dead-end-see_doctor_as_usual")).toBeVisible();
});

test("unknown QR code shows a clear message", async ({ page }) => {
  await page.goto("/h/not-a-hospital");
  await expect(page.getByTestId("dead-end-invalid_qr")).toBeVisible();
});
