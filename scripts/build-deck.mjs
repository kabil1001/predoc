// Re-exports pitch/deck.html to pitch/PreDoc-pitch-deck.pdf.
//
// The deck is authored as HTML so the text stays editable and diffable in git, and is printed to
// PDF with the Chromium that Playwright already installs for the e2e suites — no extra tooling.
// Every slide is a fixed 13.333in x 7.5in page (16:9); the overflow check below fails loudly if
// an edit pushes content past the bottom of a slide, which would otherwise be silently clipped.
//
//   node scripts/build-deck.mjs
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(root, "pitch/deck.html");
const out = resolve(root, "pitch/PreDoc-pitch-deck.pdf");

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`file://${src}`, { waitUntil: "networkidle" });

const overflowing = await page.evaluate(() =>
  [...document.querySelectorAll(".slide")]
    .map((s, i) => ({ slide: i + 1, scrollHeight: s.scrollHeight, clientHeight: s.clientHeight }))
    .filter((x) => x.scrollHeight > x.clientHeight + 2),
);

await page.pdf({ path: out, width: "13.333in", height: "7.5in", printBackground: true });
await browser.close();

if (overflowing.length) {
  console.error("Content overflows these slides and will be clipped:", overflowing);
  process.exit(1);
}
console.log(`Wrote ${out}`);
