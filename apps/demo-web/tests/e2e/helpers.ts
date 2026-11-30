// Drives the scripted patient demo journey one deliberate step at a time: press "Press to
// answer" exactly once, wait for the "we heard" preview, then tap Confirm (or Retry). Never
// double-presses the capture button — that's the whole point of these tests, which exist to
// pin down a real bug found in this session: the capture control used to (a) auto-commit without
// a confirm step, and (b) in apps/patient-web/src/pages/Demographics.tsx specifically, linger
// and re-render after a field was already captured, so a stray extra tap silently pulled the
// *next* line out of the fixed script queue and misattributed it to the current field.
import { expect, type Page } from "@playwright/test";

export interface CaptureEvent {
  label: string;
  captionBefore: string;
  heard: string;
  /** The "qa-nav-step" counter text at the moment of pressing (only present on the interview
   * screen — null on doctor-pick/demographics, which have no such nav). */
  navStep: string | null;
}

/** One press-and-confirm cycle: asserts the capture button disappears after the single press
 * (it must never still be there, inviting a second, queue-desyncing tap), then confirms. */
export async function pressOnceAndConfirm(page: Page, label: string, events: CaptureEvent[]): Promise<void> {
  const captionBefore = await page.getByTestId("caption").textContent();
  // Short timeout: ".qa-nav-step" only exists on the interview screen, not on doctor-pick or
  // demographics — without this, Playwright's default 30s wait for a locator that will never
  // match turns every non-interview press into a ~30s stall (4 of them before the interview even
  // starts is 120s on its own, enough to blow the whole test's timeout before it does anything).
  const navStep = await page.locator(".qa-nav-step").textContent({ timeout: 1000 }).catch(() => null);
  await page.getByTestId("mic").click();
  // The scripted capture animation is ~0.5-3.1s of setTimeout, so 10s used to look like a
  // generous margin. It is not, on a loaded machine: the first spec in the file also pays for
  // Vite transforming the lazily-imported patient app on demand, and under that contention this
  // wait was observed to blow 10s at a DIFFERENT question on each run (q10, then q11) while
  // passing in the normal ~39s when run on its own. Waiting longer costs nothing when the app is
  // healthy and does not hide a real fault: a missing scripted line never starts the animation at
  // all, so that case still fails here, just later.
  await page.waitForSelector('[data-testid="capture-done"]', { timeout: 30_000 });
  await expect(page.getByTestId("mic"), `"Press to answer" must be gone after one press (${label})`).toHaveCount(0);
  const heard = await page.getByTestId("voice-preview-text").textContent();
  await page.getByTestId("voice-confirm").click();
  events.push({ label, captionBefore: captionBefore ?? "", heard: heard ?? "", navStep: navStep?.trim() ?? null });
}

/** Walks from the language tile through demographics, leaving the page on the first interview
 * question. `micSelf` picks "myself" as the speaker (the only path these tests exercise).
 *
 * Doctor pick and the demographics bundle each need only the one voice confirm now — a single
 * voice match, or a captured sex, proceeds immediately instead of asking for a second Yes/No
 * right after (the patient already said "yes, that's right" a moment ago); see Demographics.tsx
 * and DoctorPicker.tsx for why this is scripted-mode-only. */
export async function toInterview(page: Page, lang: "en" | "hi", events: CaptureEvent[]): Promise<void> {
  await page.goto("/");
  await page.getByText("Patient experience").click();
  await page.waitForTimeout(300); // lazy-loaded chunk
  await page.getByTestId(`lang-${lang}`).click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("yes").click(); // consent

  await pressOnceAndConfirm(page, "doctor-pick", events);
  await page.waitForSelector('[data-testid="name"]', { timeout: 10_000 }); // straight to demographics

  await pressOnceAndConfirm(page, "demographics-name", events);
  await page.waitForSelector('[data-testid="next"]:not([disabled])', { timeout: 10_000 });
  await page.getByTestId("next").click();

  await pressOnceAndConfirm(page, "demographics-age", events);
  await page.waitForSelector('[data-testid="next"]:not([disabled])', { timeout: 10_000 });
  await page.getByTestId("next").click();

  await pressOnceAndConfirm(page, "demographics-sex", events);
  await page.waitForSelector('[data-testid="mic"]', { timeout: 20_000 }); // straight to the interview
}

/** From the first interview question through to the recap screen (not yet confirmed). */
export async function answerAllInterviewQuestions(page: Page, events: CaptureEvent[]): Promise<void> {
  for (let i = 0; i < 20; i++) {
    const recapVisible = await page.getByTestId("recap").isVisible().catch(() => false);
    if (recapVisible) return;
    await pressOnceAndConfirm(page, `interview-${i}`, events);
    await page.waitForSelector('[data-testid="mic"], [data-testid="recap"]', { timeout: 20_000 });
  }
  throw new Error("interview never reached recap after 20 questions");
}
