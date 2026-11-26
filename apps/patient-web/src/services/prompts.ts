// Fixed patient prompts per language, bundled from seed/prompts/{lang}.json (the same files
// the API and the prompt-audio synthesiser use).
const files = import.meta.glob<{ strings: Record<string, string>; _meta: { needs_review: boolean } }>(
  "../../../../seed/prompts/*.json",
  { eager: true, import: "default" },
);

const byLang: Record<string, Record<string, string>> = {};
for (const [path, mod] of Object.entries(files)) {
  const lang = path.split("/").pop()!.replace(".json", "");
  byLang[lang] = mod.strings;
}

export const LANGUAGES = ["en", "hi", "bn", "mr", "te", "ta", "gu", "kn", "ml", "pa", "od"] as const;
export type Lang = (typeof LANGUAGES)[number];

export const NATIVE_NAMES: Record<Lang, string> = {
  en: "English", hi: "हिन्दी", bn: "বাংলা", mr: "मराठी", te: "తెలుగు", ta: "தமிழ்",
  gu: "ગુજરાતી", kn: "ಕನ್ನಡ", ml: "മലയാളം", pa: "ਪੰਜਾਬੀ", od: "ଓଡ଼ିଆ",
};

export function t(lang: string, id: string, vars: Record<string, string | number> = {}): string {
  const raw = byLang[lang]?.[id] ?? byLang.en[id] ?? id;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}

/** Greeting order (prototype §3 Step 1): hospital's local language, then Hindi, then English. */
export function greetingOrder(local: string): Lang[] {
  const order = [local, "hi", "en"].filter((l, i, a) => a.indexOf(l) === i) as Lang[];
  return [...order, ...LANGUAGES.filter((l) => !order.includes(l))];
}
