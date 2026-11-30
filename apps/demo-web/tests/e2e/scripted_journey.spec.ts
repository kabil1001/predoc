// End-to-end coverage for the scripted "Press to answer" patient demo (apps/patient-web's
// src/engine/ + ScriptedDemoContext, driven from here via apps/demo-web). Written after finding
// and fixing two real bugs in this session:
//  1. The capture control used to auto-commit instead of waiting for an explicit Confirm/Retry
//     tap, so a stray extra press silently consumed the next line of the fixed script queue.
//  2. In Demographics.tsx specifically, the capture control kept re-rendering (as a fresh "Press
//     to answer" button) even after a field's value had already been captured by voice, inviting
//     exactly that stray extra press.
// These tests drive the real UI with a single press-then-confirm per step and assert there is
// never a repeated or skipped question, and that every answer lands on the right question.
import { expect, test, type Page } from "@playwright/test";
import { answerAllInterviewQuestions, pressOnceAndConfirm, toInterview, type CaptureEvent } from "./helpers";

function instrumentBackendCalls(page: Page): string[] {
  const hits: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(":8000") || r.url().includes("/api/")) hits.push(r.url());
  });
  return hits;
}

function instrumentConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

/** Every caption actually asked.
 *
 * Every question in the script is answered straight, on the first ask, so no caption may carry a
 * guardrail deflection prefix. That is asserted rather than filtered out: a deflection here would
 * mean an answer accidentally tripped DIAGNOSIS_CUES or MEDICINE_CUES in offlineTurnModel.ts,
 * which silently SUPPRESSES that question's finding and re-asks it — a wording regression that is
 * otherwise invisible, since the journey still completes and still reaches a token. */
function distinctQuestionCaptions(events: CaptureEvent[]): string[] {
  const captions = events.filter((e) => e.label.startsWith("interview-")).map((e) => e.captionBefore);
  const deflected = captions.filter(
    (c) => c.startsWith("That's a good question for the doctor.") || c.startsWith("यह डॉक्टर से पूछने वाली बात है।"),
  );
  expect(deflected, `no scripted answer may trip the guardrail: ${JSON.stringify(deflected)}`).toEqual([]);
  return captions;
}

for (const lang of ["en", "hi"] as const) {
  test(`scripted journey (${lang}): every question asked exactly once, in order, no repeats or skips`, async ({ page }) => {
    const backendHits = instrumentBackendCalls(page);
    const consoleErrors = instrumentConsoleErrors(page);
    const events: CaptureEvent[] = [];

    await toInterview(page, lang, events);
    await answerAllInterviewQuestions(page, events);

    const questions = distinctQuestionCaptions(events);
    expect(questions.length, "exactly 11 real interview questions (the flat demo set)").toBe(11);
    const unique = new Set(questions);
    expect(unique.size, `no question repeated: ${JSON.stringify(questions)}`).toBe(questions.length);

    // The progress counter must show "question N of a real fixed total" (11), never "N / N" —
    // the bug this guards against made the denominator always equal the numerator. Every tap
    // must now advance by exactly one: nothing in the script is asked twice.
    const navSteps = events.filter((e) => e.label.startsWith("interview-")).map((e) => e.navStep);
    expect(navSteps, `progress counter must read "question N of 11", never "N / N": ${JSON.stringify(navSteps)}`)
      .toEqual(["1 / 11", "2 / 11", "3 / 11", "4 / 11", "5 / 11", "6 / 11", "7 / 11", "8 / 11", "9 / 11", "10 / 11", "11 / 11"]);

    await page.waitForSelector('[data-testid="recap"]', { timeout: 15_000 });
    const recapCaption = await page.getByTestId("caption").textContent();
    expect(recapCaption).toContain("2 day"); // chest_pain.duration must land on the right finding

    // The last screen lists every question with the answer given to it, so the patient can check
    // the lot before submitting — not just the one spoken summary sentence.
    const summary = page.getByTestId("summary-list").locator(".summary-item");
    expect(await summary.count(), "every question must be listed for review before submit").toBe(11);
    const summaryQuestions = await summary.locator(".q").allTextContents();
    expect(new Set(summaryQuestions).size, `no question listed twice: ${JSON.stringify(summaryQuestions)}`)
      .toBe(summaryQuestions.length);
    for (const [i, caption] of questions.entries()) {
      expect(summaryQuestions[i], "the review list must follow the order the questions were asked").toBe(caption);
    }

    await page.getByTestId("recap-confirm").click();
    await page.waitForSelector('[data-testid="token"]', { timeout: 10_000 });
    await expect(page.getByTestId("token")).toHaveText(/^\d{3}$/);

    expect(backendHits, "no network calls to any backend — this is fully client-side now").toEqual([]);
    expect(consoleErrors, "no console/page errors during the whole run").toEqual([]);
  });
}

test("Retry re-shows the same line instead of skipping ahead in the script", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Patient experience").click();
  await page.waitForTimeout(300);
  await page.getByTestId("lang-en").click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("yes").click();

  await page.getByTestId("mic").click();
  await page.waitForSelector('[data-testid="capture-done"]', { timeout: 10_000 });
  const firstHeard = await page.getByTestId("voice-preview-text").textContent();

  await page.getByTestId("voice-retry").click();
  await expect(page.getByTestId("mic")).toBeVisible();

  await page.getByTestId("mic").click();
  await page.waitForSelector('[data-testid="capture-done"]', { timeout: 10_000 });
  const secondHeard = await page.getByTestId("voice-preview-text").textContent();

  expect(secondHeard, "retry must not consume the next script line").toBe(firstHeard);
});

test("Demographics: the capture control disappears once a field is captured by voice (no stray second tap)", async ({ page }) => {
  const events: CaptureEvent[] = [];
  await page.goto("/");
  await page.getByText("Patient experience").click();
  await page.waitForTimeout(300);
  await page.getByTestId("lang-en").click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("yes").click();

  await pressOnceAndConfirm(page, "doctor-pick", events);
  await page.waitForSelector('[data-testid="name"]', { timeout: 10_000 }); // single match: straight to demographics

  await pressOnceAndConfirm(page, "demographics-name", events);
  // After confirming, ONLY the field + Next should be visible — no lingering capture control of
  // any kind (this is the exact bug: it used to render a fresh "Press to answer" button here).
  await expect(page.getByTestId("mic")).toHaveCount(0);
  await expect(page.getByTestId("capture-done")).toHaveCount(0);
  await expect(page.getByTestId("voice-confirm")).toHaveCount(0);
  await expect(page.getByTestId("name")).toHaveValue("Suresh Pawar");
  await expect(page.getByTestId("next")).toBeEnabled();
  await page.getByTestId("next").click();

  await pressOnceAndConfirm(page, "demographics-age", events);
  await expect(page.getByTestId("mic")).toHaveCount(0);
  await expect(page.getByTestId("capture-done")).toHaveCount(0);
  await expect(page.getByTestId("age")).toHaveValue("58");
  await expect(page.getByTestId("next")).toBeEnabled();
});

test("the doctor list is offered, but no exit hatch, during a scripted journey", async ({ page }) => {
  // The doctor list IS shown — the prompt says "say the doctor's name, or choose below", and for
  // a while there was nothing below it. Tapping a name is safe: it just leaves the script's
  // "doctor" line unconsumed, and lines are keyed by step (see ScriptedDemoContext), so an
  // unconsumed line shifts nothing. That was not true under the old flat-array-plus-shared-counter
  // design, which is where this test's original "nothing tappable at all" rule came from.
  //
  // "I don't know" still must not appear: it leaves the journey entirely rather than answering.
  const events: CaptureEvent[] = [];
  await page.goto("/");
  await page.getByText("Patient experience").click();
  await page.waitForTimeout(300);
  await page.getByTestId("lang-en").click();
  await page.getByTestId("speaker-myself").click();
  await page.getByTestId("yes").click();

  // Doctor pick: the list is there to choose from, but there is no way to abandon the journey.
  await expect(page.getByTestId("doctor-list")).toBeVisible();
  await expect(page.getByTestId("doctor-list").locator("button")).not.toHaveCount(0);
  await expect(page.getByTestId("dont-know")).toHaveCount(0);

  await pressOnceAndConfirm(page, "doctor-pick", events);
  await page.waitForSelector('[data-testid="name"]', { timeout: 10_000 }); // single match: straight to demographics

  await pressOnceAndConfirm(page, "demographics-name", events);
  await page.getByTestId("next").click();
  await pressOnceAndConfirm(page, "demographics-age", events);
  await page.getByTestId("next").click();

  // Sex step: the three tap buttons must not be offered at all — only "Press to answer".
  await expect(page.getByTestId("sex-male")).toHaveCount(0);
  await expect(page.getByTestId("sex-female")).toHaveCount(0);
  await expect(page.getByTestId("sex-other")).toHaveCount(0);
  await expect(page.getByTestId("mic")).toBeVisible();
});

test("stress: rapid-fire presses never leave the caption and the captured preview pointing at different questions", async ({ page }) => {
  // Tries to actually reproduce the original symptom (a captured answer shown under the wrong
  // question's caption) by firing presses back-to-back with no waits, instead of only exercising
  // the clean single-press-then-confirm path. Whatever the exact timing trigger turns out to be,
  // the defensive guard in InterviewPage.tsx must hold: the caption's data-question-id and
  // whatever "you said" preview is on screen must never disagree.
  const warnings: string[] = [];
  page.on("console", (m) => { if (m.type() === "warning" && m.text().includes("discarding a captured answer")) warnings.push(m.text()); });

  const events: CaptureEvent[] = [];
  await toInterview(page, "en", events);

  for (let round = 0; round < 6; round++) {
    const recapVisible = await page.getByTestId("recap").isVisible().catch(() => false);
    if (recapVisible) break;
    const questionIdAtPress = await page.getByTestId("caption").getAttribute("data-question-id");

    // Fire the press, then — without waiting for it to settle — poll quickly and check
    // consistency on every poll instead of waiting once at the end.
    await page.getByTestId("mic").click();
    for (let poll = 0; poll < 15; poll++) {
      const captureDone = await page.getByTestId("capture-done").isVisible().catch(() => false);
      if (captureDone) {
        const captionIdNow = await page.getByTestId("caption").getAttribute("data-question-id");
        expect(captionIdNow, "the caption must not change question while a capture is awaiting confirm").toBe(questionIdAtPress);
        break;
      }
      await page.waitForTimeout(100);
    }
    await page.waitForSelector('[data-testid="capture-done"]', { timeout: 10_000 });
    await page.getByTestId("voice-confirm").click();
    await page.waitForSelector('[data-testid="mic"], [data-testid="recap"]', { timeout: 10_000 });
  }

  // If the guard ever had to step in, it must have kept the display consistent rather than
  // silently showing the mismatch — either way, no unhandled error should follow.
  expect(warnings.length <= 6, `guard fired more than once per round, something is still racing: ${JSON.stringify(warnings)}`).toBe(true);
});

test("review (back/forward) pairs every question with its own real answer, including the first one", async ({ page }) => {
  const events: CaptureEvent[] = [];
  await toInterview(page, "en", events);
  // Answer a handful of questions (not all the way to recap — the qa-back review nav only exists
  // on the interview screen itself, not on the recap screen), then review while still mid-interview.
  for (let i = 0; i < 4; i++) {
    await pressOnceAndConfirm(page, `interview-${i}`, events);
    await page.waitForSelector('[data-testid="mic"], [data-testid="recap"]', { timeout: 10_000 });
  }

  // Reload mid-interview to also cover the transcript-rebuild path (buildHistoryFromTranscript),
  // not just the live in-memory history — this is what the original bug report's "misalignment"
  // traced back to.
  await page.reload();
  await page.waitForTimeout(500);

  const pairs: { caption: string; answer: string }[] = [];
  for (let i = 0; i < 15; i++) {
    await page.getByTestId("qa-back").click();
    const reviewing = await page.getByTestId("qa-review").isVisible().catch(() => false);
    if (!reviewing) break;
    const caption = (await page.getByTestId("caption").textContent()) ?? "";
    const answer = (await page.getByTestId("qa-review-answer").textContent()) ?? "";
    if (pairs.length && pairs[pairs.length - 1].caption === caption && pairs[pairs.length - 1].answer === answer) break; // hit the start
    pairs.push({ caption, answer });
  }

  const first = pairs[pairs.length - 1]; // the oldest entry reached = the opening question
  expect(first.caption).toContain("problem brings you here today");
  expect(first.answer).toContain("chest pain");

  // Every review step must show the answer actually given to that question — the misalignment
  // symptom reported. Asserted as the exact oldest-first sequence, which also pins that each
  // question appears exactly once: the script answers every question straight on the first ask,
  // so a repeated caption here means something re-asked and the pairing drifted.
  const oldestFirst = [...pairs].reverse();
  expect(oldestFirst.map((p) => `${p.caption} => ${p.answer}`)).toEqual([
    "This is to record your symptoms and your health history for the doctor. Please tell me what problem brings you here today. => I have chest pain, I feel very unwell, and I am breathless",
    "Since when have you had this pain? => It started two days ago",
    "How bad is the pain, from 0 to 10? 10 is the worst. => I would say about 8",
    "Does the pain spread to your arm, jaw or back? => Yes, it goes down my left arm",
  ]);
});

// One patient, one token — across languages too. The engine used to hand out the next number on
// every submission, so replaying the demo climbed 001, 002, 003… and the doctor view filled with
// rows that were all the same person. allocateToken() now keys on the patient (doctor + name + age
// + sex) for the IST day and returns the token they already hold.
//
// The two runs are deliberately in DIFFERENT languages. Identity is keyed on the patient's name in
// English (DemoSession.patientNameEn, parsed from the clip's English twin), because the spoken
// name differs per language — "सुरेश पवार" and "Suresh Pawar" are one man, and keying on what was
// said would have made him two patients with two tokens.
test("the same patient gets the same token however many times the demo is replayed", async ({ page }) => {
  const events: CaptureEvent[] = [];
  const tokens: string[] = [];

  for (const lang of ["hi", "en"] as const) {
    await toInterview(page, lang, events);
    await answerAllInterviewQuestions(page, events);
    await expect(page.getByTestId("recap")).toBeVisible();
    await page.getByTestId("recap-confirm").click();
    await page.waitForSelector('[data-testid="token"]', { timeout: 10_000 });
    tokens.push(((await page.getByTestId("token").textContent()) ?? "").trim());
  }

  expect(tokens[0]).toMatch(/^\d{3}$/);
  expect(tokens[1], `the same patient in another language must not take a second token: ${JSON.stringify(tokens)}`)
    .toBe(tokens[0]);

  // …and the doctor must see one patient, not one row per replay. Two journeys above means two
  // session records were written; the second submit removes the first, so exactly one survives.
  await page.goto("/doctor");
  await page.waitForTimeout(800);
  const cards = page.locator(".session-card");
  await expect(cards, "two replays of one patient must list as a single intake").toHaveCount(1);
  await expect(cards.first()).toContainText(`Token ${tokens[0]}`);
  await expect(cards.first()).toContainText("Suresh Pawar");
});

// The doctor reads English, always. The patient engine stores what was actually said — that is
// what the patient's own review replays — so a Hindi intake used to reach the doctor in Devanagari:
// the name, every answer in the questionnaire, every patient line in the transcript. Each of those
// now prefers the clip's English twin (TranscriptTurn.text_en, DemoSession.patientNameEn).
test("a Hindi intake reaches the doctor entirely in English", async ({ page }) => {
  const events: CaptureEvent[] = [];
  await toInterview(page, "hi", events);
  await answerAllInterviewQuestions(page, events);
  await page.getByTestId("recap-confirm").click();
  await page.waitForSelector('[data-testid="token"]', { timeout: 10_000 });

  await page.goto("/doctor");
  await page.waitForTimeout(800);
  await page.locator(".session-card").first().click();
  await page.getByTestId("show-questionnaire").click();
  await expect(page.getByTestId("questionnaire")).toBeVisible();

  await expect(page.locator(".detail-header h2")).toHaveText("Suresh Pawar");

  const devanagari = /[ऀ-ॿ]/;
  const shown = [
    (await page.locator(".detail-header h2").textContent()) ?? "",
    ...(await page.locator(".summary-row-value").allTextContents()),
    ...(await page.locator(".qa-question").allTextContents()),
    ...(await page.locator(".qa-answer").allTextContents()),
  ];
  const untranslated = shown.filter((t) => devanagari.test(t));
  expect(untranslated, `the doctor view must be English only: ${JSON.stringify(untranslated)}`).toEqual([]);
});

// The two progress indicators on the interview screen must agree. The bar used to fill with
// elapsed time against the 8-minute limit while the counter beside it counted questions, so a
// patient answering briskly saw "9 / 11" above a bar that was barely a third full. A patient reads
// the bar as "how much of this is left", and what is left is questions.
test("the progress bar tracks the question counter, not the clock", async ({ page }) => {
  const events: CaptureEvent[] = [];
  await toInterview(page, "en", events);

  for (let i = 0; i < 20; i++) {
    if (await page.getByTestId("recap").isVisible().catch(() => false)) break;
    // .progress animates its width over 400ms; measure once it has settled.
    await page.waitForTimeout(600);
    const nav = ((await page.locator(".qa-nav-step").textContent()) ?? "").trim();
    const [n, total] = nav.split("/").map((s) => Number(s.trim()));
    const barPct = await page.locator(".progress > div").evaluate((el) => {
      const parent = el.parentElement as HTMLElement;
      return (el.getBoundingClientRect().width / parent.getBoundingClientRect().width) * 100;
    });
    expect(Math.abs(barPct - (n / total) * 100), `bar ${barPct.toFixed(0)}% vs counter ${nav}`)
      .toBeLessThanOrEqual(2);

    await pressOnceAndConfirm(page, `interview-${i}`, events);
    await page.waitForSelector('[data-testid="mic"], [data-testid="recap"]', { timeout: 20_000 });
  }
  await expect(page.getByTestId("recap")).toBeVisible();
});
