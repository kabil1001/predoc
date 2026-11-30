// Deterministic parsers for spoken/scripted answers — 1:1 port of
// services/api/app/intake/parsing.py. Coverage: English, Hindi (Devanagari and romanised) in
// full; the other nine languages for yes/no, speaker role and sex keywords, and digits for
// numbers. Anything not understood returns null.

const YES = new Set([
  "yes", "yeah", "yep", "ok", "okay", "sure", "agree", "haan", "han", "ha", "haa", "ji", "jee", "theek", "thik",
  "हाँ", "हां", "हा", "जी", "ठीक", "हो", "होय", "হ্যাঁ", "হ্যা", "ঠিক", "అవును", "సరే", "ஆம்", "சரி", "ஆமா",
  "હા", "ಹೌದು", "ಸರಿ", "അതെ", "ശരി", "ഉവ്വ്", "ਹਾਂ", "ਜੀ", "ਠੀਕ", "ହଁ", "ଠିକ୍", "aamam", "avunu", "houdu",
]);
const NO = new Set([
  "no", "nope", "nah", "disagree", "nahi", "nahin", "na", "mat", "nako", "illa", "illai", "kaadu", "venda",
  "नहीं", "नही", "ना", "मत", "नाही", "না", "কাদু", "కాదు", "వద్దు", "இல்லை", "வேண்டாம்", "ના", "ಇಲ್ಲ", "ಬೇಡ",
  "ഇല്ല", "വേണ്ട", "ਨਹੀਂ", "ਨਾ", "ନା", "ନାହିଁ",
  "లేదు", "ಇಲ್ಲಿಲ್ಲ", // te "there isn't / no", the natural negative to "are you taking any medicines?"
]);

export function words(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .split(/[\s,.!?।॥\-–—'"]+/)
    .filter((w) => w.length > 0);
}

export function parseYesNo(text: string): boolean | null {
  const ws = words(text);
  const yes = ws.some((w) => YES.has(w));
  const no = ws.some((w) => NO.has(w));
  if (yes === no) return null; // neither, or contradictory
  return yes;
}

export const RELATIONS = ["son", "daughter", "mother", "father", "husband", "wife", "other"] as const;
export type Relation = (typeof RELATIONS)[number];

const RELATION_WORDS: Record<Exclude<Relation, "other">, Set<string>> = {
  son: new Set(["son", "beta", "bete", "betaa", "बेटा", "बेटे", "पुत्र", "मुलगा", "ছেলে", "కొడుకు", "மகன்",
    "દીકરો", "ಮಗ", "മകൻ", "ਪੁੱਤਰ", "ਬੇਟਾ", "ପୁଅ"]),
  daughter: new Set(["daughter", "beti", "बेटी", "मुलगी", "মেয়ে", "కూతురు", "மகள்", "દીકરી", "ಮಗಳು", "മകൾ", "ਧੀ",
    "ਬੇਟੀ", "ଝିଅ"]),
  mother: new Set(["mother", "mom", "mum", "maa", "ma", "mummy", "amma", "aai", "माँ", "मां", "माता", "मम्मी", "आई",
    "মা", "అమ్మ", "அம்மா", "મા", "ಅಮ್ಮ", "അമ്മ", "ਮਾਂ", "ମା"]),
  father: new Set(["father", "dad", "papa", "pitaji", "baba", "appa", "nanna", "पिता", "पापा", "पिताजी", "बाबा",
    "वडील", "বাবা", "నాన్న", "அப்பா", "પિતા", "ಅಪ್ಪ", "അച്ഛൻ", "ਪਿਤਾ", "ਪਾਪਾ", "ବାପା"]),
  husband: new Set(["husband", "pati", "पति", "नवरा", "স্বামী", "భర్త", "கணவர்", "પતિ", "ಗಂಡ", "ഭർത്താവ്", "ਪਤੀ",
    "ସ୍ୱାମୀ"]),
  wife: new Set(["wife", "patni", "biwi", "पत्नी", "बीवी", "बायको", "স্ত্রী", "భార్య", "மனைவி", "પત્ની", "ಹೆಂಡತಿ",
    "ഭാര്യ", "ਪਤਨੀ", "ସ୍ତ୍ରୀ"]),
};
const SELF_WORDS = new Set([
  "myself", "me", "self", "main", "mai", "khud", "मैं", "खुद", "ख़ुद", "स्वतः", "मी", "আমি", "নিজে",
  "నేనే", "நானே", "હું", "ನಾನೇ", "ഞാൻ", "ਮੈਂ", "ਆਪ", "ମୁଁ", "ନିଜେ",
]);

export function parseSpeaker(text: string): { role: "patient" | "caregiver"; relation: Relation | null } | null {
  const ws = new Set(words(text));
  for (const [relation, vocab] of Object.entries(RELATION_WORDS) as [Exclude<Relation, "other">, Set<string>][]) {
    if ([...vocab].some((w) => ws.has(w))) return { role: "caregiver", relation };
  }
  if ([...SELF_WORDS].some((w) => ws.has(w))) return { role: "patient", relation: null };
  return null;
}

const MALE = new Set([
  "male", "man", "boy", "purush", "aadmi", "ladka", "पुरुष", "आदमी", "लड़का", "পুরুষ", "ছেলে", "పురుషుడు",
  "ஆண்", "પુરુષ", "ಗಂಡು", "പുരുഷൻ", "ਮਰਦ", "ପୁରୁଷ",
]);
const FEMALE = new Set([
  "female", "woman", "girl", "mahila", "aurat", "ladki", "stree", "महिला", "औरत", "लड़की", "स्त्री",
  "মহিলা", "মেয়ে", "స్త్రీ", "பெண்", "સ્ત્રી", "ಹೆಣ್ಣು", "സ്ത്രീ", "ਔਰਤ", "ମହିଳା",
]);

export function parseSex(text: string): "male" | "female" | null {
  const ws = new Set(words(text));
  const male = [...MALE].some((w) => ws.has(w));
  const female = [...FEMALE].some((w) => ws.has(w));
  if (male === female) return null;
  return male ? "male" : "female";
}

export const EN_UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
export const EN_TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const HI_ROMAN = (
  "ek do teen char paanch chhah saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah " +
  "unnis bees ikkis bais teis chaubis pachchis chhabbis sattais atthais untis tees iktis battis taintis " +
  "chautis paintis chhattis saintis adtis untalis chalis iktalis bayalis taintalis chavalis paintalis " +
  "chhiyalis saintalis adtalis unchas pachas ikyavan bavan tirpan chauvan pachpan chhappan sattavan " +
  "atthavan unsath saath iksath basath tirsath chausath painsath chhiyasath sadsath adsath unhattar " +
  "sattar ikhattar bahattar tihattar chauhattar pachhattar chhihattar satattar athattar unasi assi " +
  "ikyasi bayasi tirasi chaurasi pachasi chhiyasi sattasi atthasi navasi nabbe ikyanve banve tiranve " +
  "chauranve pachanve chhiyanve sattanve atthanve ninyanve sau"
).split(" ");
const HI_DEVANAGARI = (
  "एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस " +
  "तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस " +
  "उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन " +
  "तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर " +
  "सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी " +
  "चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे " +
  "अट्ठानवे निन्यानवे सौ"
).split(" ");
export const HI_NUM: Record<string, number> = {};
HI_ROMAN.forEach((w, i) => { HI_NUM[w] = i + 1; });
HI_DEVANAGARI.forEach((w, i) => { HI_NUM[w] = i + 1; });
Object.assign(HI_NUM, {
  char: 4, chaar: 4, panch: 5, chhe: 6, che: 6, chheh: 6, bawan: 52, baavan: 52,
  pachaas: 50, chalees: 40, bees: 20, tees: 30, saath: 60, sattar: 70, pachas: 50,
  "पांच": 5, "छः": 6, "छे": 6,
});
export const FRACTIONS: Record<string, number> = {
  dedh: 1.5, dhai: 2.5, derh: 1.5, adha: 0.5, aadha: 0.5, "डेढ़": 1.5, "ढाई": 2.5, "आधा": 0.5, half: 0.5,
};
const MONTH_WORDS = new Set([
  "month", "months", "mahina", "mahine", "mahinay", "mahino", "महीना", "महीने", "महीनों", "মাস",
  "నెలలు", "నెల", "மாதம்", "மாதங்கள்", "મહિના", "ತಿಂಗಳು", "മാസം", "ਮਹੀਨੇ", "ମାସ", "महिने",
]);

// Digit blocks for Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam.
const DIGIT_ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66];
export function translateIndicDigits(text: string): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    let mapped: string | null = null;
    for (const z of DIGIT_ZEROS) {
      if (cp >= z && cp <= z + 9) { mapped = String(cp - z); break; }
    }
    out += mapped ?? ch;
  }
  return out;
}

function englishNumber(ws: string[]): number | null {
  let total = 0;
  let found = false;
  for (const w of ws) {
    if (w in EN_TENS) { total += EN_TENS[w]; found = true; }
    else if (w in EN_UNITS) { total += EN_UNITS[w]; found = true; }
    else if (w === "hundred" && found) { total *= 100; }
  }
  return found ? total : null;
}

export function parseAge(text: string): number | null {
  const translated = translateIndicDigits(text);
  const ws = words(translated.replace(/-/g, " "));
  const inMonths = ws.some((w) => MONTH_WORDS.has(w));
  let value: number | null = null;
  const digits = translated.match(/\d+(?:\.\d+)?/);
  if (digits) value = parseFloat(digits[0]);
  if (value === null) {
    for (const w of ws) {
      if (w in FRACTIONS) { value = FRACTIONS[w]; break; }
      if (w in HI_NUM) { value = HI_NUM[w]; break; }
    }
  }
  if (value === null) value = englishNumber(ws);
  if (value === null) return null;
  const years = inMonths ? value / 12 : value;
  if (!(years >= 0 && years < 130)) return null;
  return Math.round(years * 100) / 100;
}

// "My name is …" in each offered language, stripped so only the name itself is kept. Without the
// non-Devanagari entries a Tamil answer came through as "என் பெயர் சுரேஷ் பவார்" — the carrier
// phrase stored as part of the patient's name.
const NAME_PREFIXES =
  /\b(my name is|name is|i am|i'm|mera naam|meraa naam|naam|mera|hai|he|patient is)\b|मेरा नाम|नाम|है|என்னுடைய பெயர்|என் பெயர்|பெயர்|நான்|నా పేరు|పేరు|నేను|ನನ್ನ ಹೆಸರು|ಹೆಸರು|ನಾನು/gi;

export function parseName(text: string): string | null {
  const cleaned1 = text.replace(NAME_PREFIXES, " ");
  const cleaned2 = cleaned1.replace(/[.,!?।]/g, " ");
  const name = cleaned2.split(/\s+/).filter(Boolean).join(" ");
  if (!name) return null;
  const isAscii = [...name].every((ch) => ch.codePointAt(0)! < 128);
  return isAscii ? name.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()) : name;
}
