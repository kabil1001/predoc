// Fixed patient prompts per language, bundled from engine/data/prompts/{lang}.json — ported
// verbatim from what used to be seed/prompts/{lang}.json (see services/_convert_seed_to_json.py's
// one-time conversion), now that there is no backend to share that directory with.
const files = import.meta.glob<{ strings: Record<string, string>; _meta: { needs_review: boolean } }>(
  "../engine/data/prompts/*.json",
  { eager: true, import: "default" },
);

const byLang: Record<string, Record<string, string>> = {};
for (const [path, mod] of Object.entries(files)) {
  const lang = path.split("/").pop()!.replace(".json", "");
  byLang[lang] = mod.strings;
}

export const LANGUAGES = ["en", "hi", "bn", "mr", "te", "ta", "gu", "kn", "ml", "pa", "od"] as const;
export type Lang = (typeof LANGUAGES)[number];

// The languages this build actually offers end to end — tiles, switcher, and (in the scripted
// demo) a full set of answer lines plus the engine lexicon entries needed to understand them.
// `LANGUAGES` above stays complete because every prompts/*.json is complete; widening is a matter
// of adding a code here, and the demo-script completeness test then fails until its answer lines
// and symptom/cue keywords exist, rather than letting that language degrade silently.
// Kept in sync with hospital.json's `languages` by a test.
export const OFFERED_LANGUAGES = ["en", "hi", "ta", "te", "kn"] as const;
export type OfferedLang = (typeof OFFERED_LANGUAGES)[number];

export const NATIVE_NAMES: Record<Lang, string> = {
  en: "English", hi: "हिन्दी", bn: "বাংলা", mr: "मराठी", te: "తెలుగు", ta: "தமிழ்",
  gu: "ગુજરાતી", kn: "ಕನ್ನಡ", ml: "മലയാളം", pa: "ਪੰਜਾਬੀ", od: "ଓଡ଼ିଆ",
};

export function t(lang: string, id: string, vars: Record<string, string | number> = {}): string {
  const raw = byLang[lang]?.[id] ?? byLang.en[id] ?? id;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}

/** The language this build opens in before the patient has chosen one: the welcome line, the
 * spoken greeting and the first tile. English by request; the prototype's §3 Step 1 order put the
 * hospital's local language first instead. */
export const DEFAULT_LANGUAGE = "en";

/** Greeting order: English first, then the hospital's local language, then Hindi, then the rest. */
export function greetingOrder(local: string): Lang[] {
  const order = [DEFAULT_LANGUAGE, local, "hi"].filter((l, i, a) => a.indexOf(l) === i) as Lang[];
  return [...order, ...LANGUAGES.filter((l) => !order.includes(l))];
}
