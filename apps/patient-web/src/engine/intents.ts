// "Repeat" and "I don't know" control phrases — 1:1 port of services/api/app/intake/intents.py.
import controlPhrasesData from "./data/control-phrases.json";

type Phrases = Record<"repeat" | "dont_know", Record<string, string[]>>;
const PHRASES = controlPhrasesData as Phrases;

function norm(text: string): string {
  return text.toLowerCase().replace(/[.,!?।॥'"]/g, " ").replace(/['’]/g, "'").split(/\s+/).filter(Boolean).join(" ");
}

export function controlIntent(text: string, lang: string): "repeat" | "dont_know" | null {
  const t = norm(text);
  if (!t) return null;
  for (const intent of ["repeat", "dont_know"] as const) {
    const table = PHRASES[intent];
    const candidates = new Set([...(table[lang] ?? []), ...(table.en ?? [])].map(norm));
    if (candidates.has(t)) return intent;
  }
  return null;
}
