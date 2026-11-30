// Numbers, durations and drug names in patient speech — 1:1 port of
// services/api/app/ai/numbers.py.
import drugNamesData from "./data/drug-names.json";
import { toLatin } from "./voiceMatch";
import { EN_TENS, EN_UNITS, FRACTIONS, HI_NUM, translateIndicDigits, words } from "./parsing";

const UNIT_GROUPS: Record<string, string> = {
  hour: "hour hours hr hrs ghanta ghante ghanton घंटा घंटे घंटों",
  day: "day days din dino dinon दिन दिनों দিন రోజు రోజులు நாள் நாட்கள் દિવસ ದಿನ ದಿನಗಳು ദിവസം ਦਿਨ ଦିନ दिवस",
  week: "week weeks hafta hafte hafton हफ़्ता हफ़्ते हफ्ता हफ्ते सप्ताह সপ্তাহ వారం వారాలు வாரம் வாரங்கள் અઠવાડિયા ವಾರ ആഴ്ച ਹਫ਼ਤੇ ସପ୍ତାହ आठवडे",
  month: "month months mahina mahine महीना महीने মাস నెల నెలలు மாதம் மாதங்கள் મહિના ತಿಂಗಳು മാസം ਮਹੀਨੇ ମାସ महिने",
  year: "year years saal sal varsh साल वर्ष বছর సంవత్సరం ஆண்டு வருடம் વર્ષ ವರ್ಷ വർഷം ਸਾਲ ବର୍ଷ",
};
export const UNIT_WORDS: Record<string, string> = {};
for (const [unit, list] of Object.entries(UNIT_GROUPS)) {
  for (const w of list.split(" ")) UNIT_WORDS[w] = unit;
}
const RELATIVE: Record<string, [string, number]> = {
  yesterday: ["day", 1.0], kal: ["day", 1.0], "कल": ["day", 1.0], today: ["day", 0.0],
  aaj: ["day", 0.0], "आज": ["day", 0.0],
};

export function numbersIn(text: string, english = false): Set<number> {
  const t = translateIndicDigits(text);
  const out = new Set<number>();
  for (const d of t.match(/\d+(?:\.\d+)?/g) ?? []) out.add(parseFloat(d));
  const ws = words(t.replace(/-/g, " "));
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    const nxt = i + 1 < ws.length ? ws[i + 1] : "";
    if (w in EN_TENS) {
      const unit = EN_UNITS[nxt] ?? 0;
      out.add(EN_TENS[w] + (unit < 10 ? unit : 0));
    } else if (w in EN_UNITS && !(i > 0 && ws[i - 1] in EN_TENS)) {
      if (w === "one" && english && !(nxt in UNIT_WORDS)) continue;
      out.add(EN_UNITS[w]);
    } else if (!english && w in HI_NUM) {
      out.add(HI_NUM[w]);
    } else if (w in FRACTIONS) {
      out.add(FRACTIONS[w]);
    }
  }
  return out;
}

export function unitsIn(text: string): Set<string> {
  return new Set(words(text).filter((w) => w in UNIT_WORDS).map((w) => UNIT_WORDS[w]));
}

export function durationIn(text: string): [number, string] | null {
  const t = translateIndicDigits(text);
  const ws = words(t);
  const nums = numbersIn(t);
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    if (w in UNIT_WORDS) {
      const prev = i > 0 ? ws[i - 1] : "";
      const prevNums = numbersIn(prev);
      const n = prevNums.size > 0 ? [...prevNums][0] : (nums.size > 0 ? Math.min(...nums) : 1.0);
      return [n, UNIT_WORDS[w]];
    }
  }
  for (const w of ws) {
    if (w in RELATIVE) return [RELATIVE[w][1], RELATIVE[w][0]];
  }
  return null;
}

const DRUG_NAMES = new Set(drugNamesData as string[]);

export function drugsIn(text: string): Set<string> {
  const latin = toLatin(text).toLowerCase();
  const ws = new Set(latin.match(/[a-z]+/g) ?? []);
  const out = new Set<string>();
  for (const d of DRUG_NAMES) if (ws.has(d)) out.add(d);
  return out;
}
