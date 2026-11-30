// Spoken doctor name -> top-3 eligible doctors. Rewrite (not a port) of
// services/api/app/doctors/voice_match.py for the no-backend engine: the normalisation pipeline
// (honorific stripping, spelling-variant collapse) is kept verbatim; the Python-only
// `indic_transliteration` + `rapidfuzz` dependencies are replaced with a small local Indic
// transliterator and a plain Levenshtein-ratio function — enough to fuzzy-match a handful of
// known doctor names.
//
// The Indic blocks in Unicode (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu,
// Kannada, Malayalam) all inherit the same ISCII-derived layout: within each 0x80-wide block the
// same offset means the same letter, so "ka" is base+0x15 and the AA matra is base+0x3E in every
// one of them. Keying the tables by *offset* instead of by character therefore transliterates all
// nine scripts with one set of tables — which is what lets a patient pick their doctor by voice in
// Tamil, Telugu or Kannada, not only in Hindi.
const CONSONANTS: Record<number, string> = {
  0x15: "ka", 0x16: "kha", 0x17: "ga", 0x18: "gha", 0x19: "nga",
  0x1a: "cha", 0x1b: "chha", 0x1c: "ja", 0x1d: "jha", 0x1e: "nya",
  0x1f: "ta", 0x20: "tha", 0x21: "da", 0x22: "dha", 0x23: "na",
  0x24: "ta", 0x25: "tha", 0x26: "da", 0x27: "dha", 0x28: "na",
  0x29: "na", 0x2a: "pa", 0x2b: "pha", 0x2c: "ba", 0x2d: "bha", 0x2e: "ma",
  0x2f: "ya", 0x30: "ra", 0x31: "ra", 0x32: "la", 0x33: "la", 0x34: "la", 0x35: "va",
  0x36: "sha", 0x37: "sha", 0x38: "sa", 0x39: "ha",
};
const MATRAS: Record<number, string> = {
  0x3e: "aa", 0x3f: "i", 0x40: "ii", 0x41: "u", 0x42: "uu", 0x43: "ri",
  0x46: "e", 0x47: "e", 0x48: "ai", 0x49: "o", 0x4a: "o", 0x4b: "o", 0x4c: "au",
};
const INDEP_VOWELS: Record<number, string> = {
  0x05: "a", 0x06: "aa", 0x07: "i", 0x08: "ii", 0x09: "u", 0x0a: "uu", 0x0b: "ri",
  0x0e: "e", 0x0f: "e", 0x10: "ai", 0x12: "o", 0x13: "o", 0x14: "au",
};
const VIRAMA = 0x4d;
const ANUSVARA = 0x02;
const CHANDRABINDU = 0x01;
const VISARGA = 0x03;

/** Offset within its Indic block, or null if this character isn't in one. */
function indicOffset(ch: string): number | null {
  const cp = ch.codePointAt(0)!;
  if (cp < 0x0900 || cp > 0x0d7f) return null;
  return cp % 0x80;
}

/** Transliterate Indic runs to a Latin approximation; other text passes through unchanged. */
export function toLatin(text: string): string {
  let out = "";
  const chars = [...text.normalize("NFC")];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const off = indicOffset(ch);
    if (off === null) { out += ch; continue; }
    if (off in INDEP_VOWELS) { out += INDEP_VOWELS[off]; continue; }
    if (off in CONSONANTS) {
      const nextOff = chars[i + 1] !== undefined ? indicOffset(chars[i + 1]) : null;
      if (nextOff === VIRAMA) { out += CONSONANTS[off].slice(0, -1); i++; continue; }
      if (nextOff !== null && nextOff in MATRAS) { out += CONSONANTS[off].slice(0, -1) + MATRAS[nextOff]; i++; continue; }
      out += CONSONANTS[off];
      continue;
    }
    if (off === ANUSVARA || off === CHANDRABINDU) { out += "n"; continue; }
    if (off === VISARGA) { out += "h"; continue; }
    // digits handled separately by translateIndicDigits(); nukta and stray marks dropped
  }
  return out;
}

const STOPWORDS_RAW = (
  "doctor dr doc daktar dakter daktor dactor doktar doktor dokter dagdar daktaru taktar tak " +
  "sahab saheb sahib saab sab madam maadam mam medam ji jee wale wala wali vale vala vali " +
  "room ke ka ki ko se the ne miss mister mr mrs sir garu avaru"
);

const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8",
  nine: "9", ten: "10", eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15",
  sixteen: "16", seventeen: "17", eighteen: "18", nineteen: "19", twenty: "20",
};

export const MATCH_THRESHOLD = 70.0;

export function normaliseWord(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!w || /^\d+$/.test(w)) return w;
  const pairs: [string, string][] = [
    ["ph", "f"], ["bh", "b"], ["dh", "d"], ["th", "t"], ["kh", "k"], ["gh", "g"], ["ch", "c"],
    ["sh", "s"], ["ck", "k"], ["q", "k"], ["z", "j"], ["w", "v"], ["ee", "i"], ["oo", "u"],
    ["aa", "a"], ["ii", "i"], ["uu", "u"], ["y", "i"],
  ];
  for (const [a, b] of pairs) w = w.split(a).join(b);
  if (w.length > 0) w = w[0] + w.slice(1).replace(/h/g, "");
  w = w.replace(/d/g, "t").replace(/g/g, "k").replace(/b/g, "p");
  w = w.replace(/(.)\1+/g, "$1");
  if (w.length > 3 && w.endsWith("a") && !"aeiou".includes(w[w.length - 2]) && !"aeiou".includes(w[w.length - 3])) {
    w = w.slice(0, -1);
  }
  w = w.replace(/av$/, "ao").replace(/ava$/, "ao");
  return w;
}

const STOPWORDS = new Set(STOPWORDS_RAW.split(" ").map(normaliseWord));

/** Simple Levenshtein-ratio (0-100), analogous enough to rapidfuzz's fuzz.ratio for our purpose
 * of matching a handful of known names. */
export function ratio(a: string, b: string): number {
  if (!a && !b) return 100;
  if (!a || !b) return 0;
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  const dist = dp[m][n];
  return (1 - dist / (m + n)) * 100;
}

export function queryTokens(text: string): string[] {
  const latin = toLatin(text);
  let tokens = latin.split(/[\s,.\-!?।]+/).map(normaliseWord);
  tokens = tokens.filter(Boolean).map((t) => NUMBER_WORDS[t] ?? t);
  const keep: string[] = [];
  for (const t of tokens) {
    if (/^\d+$/.test(t)) { keep.push(t); continue; }
    if (STOPWORDS.has(t)) continue;
    if ([...STOPWORDS].some((s) => s.length >= 5 && ratio(t, s) >= 90)) continue;
    keep.push(t);
  }
  return keep;
}

export interface Candidate {
  doctorId: string;
  fullName: string;
  roomNo: string | null;
}

export function nameTokens(fullName: string): string[] {
  return fullName.split(/\s+/).map(normaliseWord).filter((t) => t && !STOPWORDS.has(t));
}

export function score(tokens: string[], cand: Candidate): number {
  if (tokens.length === 0) return 0;
  if (cand.roomNo && tokens.some((t) => t === cand.roomNo)) return 100;
  const words = tokens.filter((t) => !/^\d+$/.test(t));
  if (words.length === 0) return 0;
  const names = nameTokens(cand.fullName);
  const perWord = words.map((w) => Math.max(...names.map((n) => ratio(w, n))));
  const best = Math.max(...perWord);
  const bonus = perWord.filter((s) => s >= MATCH_THRESHOLD).reduce((a, b) => a + b, 0) - best;
  return Math.min(100, best + 0.1 * bonus);
}

export function rank(text: string, candidates: Candidate[], limit = 3): { candidate: Candidate; score: number }[] {
  const tokens = queryTokens(text);
  const scored = candidates.map((c) => ({ candidate: c, score: Math.round(score(tokens, c) * 10) / 10 }));
  const hits = scored.filter((s) => s.score >= MATCH_THRESHOLD);
  hits.sort((a, b) => b.score - a.score || a.candidate.fullName.localeCompare(b.candidate.fullName));
  return hits.slice(0, limit);
}
