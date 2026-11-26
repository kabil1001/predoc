"""Deterministic parsers for spoken answers in the scripted steps (no LLM; plan.md Summary).

Coverage: English, Hindi (Devanagari and romanised/Hinglish) in full; the other nine
languages for yes/no, speaker role and sex keywords, and digits for numbers. Anything not
understood returns None, and the patient app falls back to its tap/number-pad controls
(Constitution Article II: tap is always the fallback).
"""

import re
import unicodedata

# ---- yes / no -----------------------------------------------------------------------------
_YES = {
    "yes", "yeah", "yep", "ok", "okay", "sure", "agree", "haan", "han", "ha", "haa", "ji", "jee", "theek", "thik",
    "हाँ", "हां", "हा", "जी", "ठीक", "हो", "होय", "হ্যাঁ", "হ্যা", "ঠিক", "అవును", "సరే", "ஆம்", "சரி", "ஆமா",
    "હા", "ಹೌದು", "ಸರಿ", "അതെ", "ശരി", "ഉവ്വ്", "ਹਾਂ", "ਜੀ", "ਠੀਕ", "ହଁ", "ଠିକ୍", "aamam", "avunu", "houdu",
}
_NO = {
    "no", "nope", "nah", "disagree", "nahi", "nahin", "na", "mat", "nako", "illa", "illai", "kaadu", "venda",
    "नहीं", "नही", "ना", "मत", "नाही", "না", "কাদু", "కాదు", "వద్దు", "இல்லை", "வேண்டாம்", "ના", "ಇಲ್ಲ", "ಬೇಡ",
    "ഇല്ല", "വേണ്ട", "ਨਹੀਂ", "ਨਾ", "ନା", "ନାହିଁ",
}


def _words(text: str) -> list[str]:
    text = unicodedata.normalize("NFC", text.lower())
    return [w for w in re.split(r"[\s,.!?।॥\-–—'\"]+", text) if w]


def parse_yes_no(text: str) -> bool | None:
    words = _words(text)
    yes = any(w in _YES for w in words)
    no = any(w in _NO for w in words)
    if yes == no:  # neither, or contradictory ("haan... nahi")
        return None
    return yes


# ---- speaker role -------------------------------------------------------------------------
RELATIONS = ("son", "daughter", "mother", "father", "husband", "wife", "other")
_RELATION_WORDS: dict[str, set[str]] = {
    "son": {"son", "beta", "bete", "betaa", "बेटा", "बेटे", "पुत्र", "मुलगा", "ছেলে", "కొడుకు", "மகன்",
            "દીકરો", "ಮಗ", "മകൻ", "ਪੁੱਤਰ", "ਬੇਟਾ", "ପୁଅ"},
    "daughter": {"daughter", "beti", "बेटी", "मुलगी", "মেয়ে", "కూతురు", "மகள்", "દીકરી", "ಮಗಳು", "മകൾ", "ਧੀ",
                 "ਬੇਟੀ", "ଝିଅ"},
    "mother": {"mother", "mom", "mum", "maa", "ma", "mummy", "amma", "aai", "माँ", "मां", "माता", "मम्मी", "आई",
               "মা", "అమ్మ", "அம்மா", "મા", "ಅಮ್ಮ", "അമ്മ", "ਮਾਂ", "ମା"},
    "father": {"father", "dad", "papa", "pitaji", "baba", "appa", "nanna", "पिता", "पापा", "पिताजी", "बाबा",
               "वडील", "বাবা", "నాన్న", "அப்பா", "પિતા", "ಅಪ್ಪ", "അച്ഛൻ", "ਪਿਤਾ", "ਪਾਪਾ", "ବାପା"},
    "husband": {"husband", "pati", "पति", "नवरा", "স্বামী", "భర్త", "கணவர்", "પતિ", "ಗಂಡ", "ഭർത്താവ്", "ਪਤੀ",
                "ସ୍ୱାମୀ"},
    "wife": {"wife", "patni", "biwi", "पत्नी", "बीवी", "बायको", "স্ত্রী", "భార్య", "மனைவி", "પત્ની", "ಹೆಂಡತಿ",
             "ഭാര്യ", "ਪਤਨੀ", "ସ୍ତ୍ରୀ"},
}
_SELF_WORDS = {"myself", "me", "self", "main", "mai", "khud", "मैं", "खुद", "ख़ुद", "स्वतः", "मी", "আমি", "নিজে",
               "నేనే", "நானே", "હું", "ನಾನೇ", "ഞാൻ", "ਮੈਂ", "ਆਪ", "ମୁଁ", "ନିଜେ"}


def parse_speaker(text: str) -> tuple[str, str | None] | None:
    """Returns (role, relation) or None if unclear."""
    words = set(_words(text))
    for relation, vocab in _RELATION_WORDS.items():
        if words & vocab:
            return "caregiver", relation
    if words & _SELF_WORDS:
        return "patient", None
    return None


# ---- sex ----------------------------------------------------------------------------------
_MALE = {"male", "man", "boy", "purush", "aadmi", "ladka", "पुरुष", "आदमी", "लड़का", "পুরুষ", "ছেলে", "పురుషుడు",
         "ஆண்", "પુરુષ", "ಗಂಡು", "പുരുഷൻ", "ਮਰਦ", "ପୁରୁଷ"}
_FEMALE = {"female", "woman", "girl", "mahila", "aurat", "ladki", "stree", "महिला", "औरत", "लड़की", "स्त्री",
           "মহিলা", "মেয়ে", "స్త్రీ", "பெண்", "સ્ત્રી", "ಹೆಣ್ಣು", "സ്ത്രീ", "ਔਰਤ", "ମହିଳା"}


def parse_sex(text: str) -> str | None:
    words = set(_words(text))
    male, female = bool(words & _MALE), bool(words & _FEMALE)
    if male == female:
        return None
    return "male" if male else "female"


# ---- age ----------------------------------------------------------------------------------
_EN_UNITS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
    "seventeen": 17, "eighteen": 18, "nineteen": 19,
}
_EN_TENS = {"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}

# Hindi numbers 1–100 are irregular, so they are listed whole (romanised as patients/STT write them).
_HI_ROMAN = (
    "ek do teen char paanch chhah saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah "
    "unnis bees ikkis bais teis chaubis pachchis chhabbis sattais atthais untis tees iktis battis taintis "
    "chautis paintis chhattis saintis adtis untalis chalis iktalis bayalis taintalis chavalis paintalis "
    "chhiyalis saintalis adtalis unchas pachas ikyavan bavan tirpan chauvan pachpan chhappan sattavan "
    "atthavan unsath saath iksath basath tirsath chausath painsath chhiyasath sadsath adsath unhattar "
    "sattar ikhattar bahattar tihattar chauhattar pachhattar chhihattar satattar athattar unasi assi "
    "ikyasi bayasi tirasi chaurasi pachasi chhiyasi sattasi atthasi navasi nabbe ikyanve banve tiranve "
    "chauranve pachanve chhiyanve sattanve atthanve ninyanve sau"
).split()
_HI_DEVANAGARI = (
    "एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस "
    "तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस "
    "उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन "
    "तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर "
    "सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी "
    "चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे "
    "अट्ठानवे निन्यानवे सौ"
).split()
_HI_NUM: dict[str, float] = {w: i + 1 for i, w in enumerate(_HI_ROMAN)}
_HI_NUM.update({w: i + 1 for i, w in enumerate(_HI_DEVANAGARI)})
# Common spelling variants heard from STT.
_HI_NUM.update({"char": 4, "chaar": 4, "panch": 5, "chhe": 6, "che": 6, "chheh": 6, "bawan": 52, "baavan": 52,
                "pachaas": 50, "chalees": 40, "bees": 20, "tees": 30, "saath": 60, "sattar": 70, "pachas": 50,
                "पांच": 5, "छः": 6, "छे": 6})
_FRACTIONS = {"dedh": 1.5, "dhai": 2.5, "derh": 1.5, "adha": 0.5, "aadha": 0.5, "डेढ़": 1.5, "ढाई": 2.5, "आधा": 0.5,
              "half": 0.5}
_MONTH_WORDS = {"month", "months", "mahina", "mahine", "mahinay", "mahino", "महीना", "महीने", "महीनों", "মাস",
                "నెలలు", "నెల", "மாதம்", "மாதங்கள்", "મહિના", "ತಿಂಗಳು", "മാസം", "ਮਹੀਨੇ", "ମାସ", "महिने"}
# Digit blocks for Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam.
_DIGIT_ZEROS = (0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66)
_INDIC_DIGITS = {z + i: ord("0") + i for z in _DIGIT_ZEROS for i in range(10)}


def _english_number(words: list[str]) -> float | None:
    total, found = 0, False
    for w in words:
        if w in _EN_TENS:
            total += _EN_TENS[w]
            found = True
        elif w in _EN_UNITS:
            total += _EN_UNITS[w]
            found = True
        elif w == "hundred" and found:
            total *= 100
    return float(total) if found else None


def parse_age(text: str) -> float | None:
    """Age in years (fractional for infants: "paanch mahine" → 0.42). None if not understood."""
    text = text.translate(_INDIC_DIGITS)
    words = _words(text.replace("-", " "))
    in_months = any(w in _MONTH_WORDS for w in words)
    value: float | None = None
    digits = re.findall(r"\d+(?:\.\d+)?", text)
    if digits:
        value = float(digits[0])
    if value is None:
        for w in words:
            if w in _FRACTIONS:
                value = _FRACTIONS[w]
                break
            if w in _HI_NUM:
                value = _HI_NUM[w]
                break
    if value is None:
        value = _english_number(words)
    if value is None:
        return None
    years = value / 12 if in_months else value
    if not 0 <= years < 130:
        return None
    return round(years, 2)


def parse_name(text: str) -> str | None:
    """The spoken name, minus filler like "my name is" / "mera naam … hai"."""
    cleaned = re.sub(
        r"(?i)\b(my name is|name is|i am|i'm|mera naam|meraa naam|naam|mera|hai|he|patient is)\b|मेरा नाम|नाम|है",
        " ", text,
    )
    cleaned = re.sub(r"[.,!?।]", " ", cleaned)
    name = " ".join(cleaned.split())
    return name.title() if name and name.isascii() else (name or None)
