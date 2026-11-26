"""The 11 supported POC languages (PREDOC_TECHNICAL_SPEC.md §8.2 hospital.languages)."""

SUPPORTED_LANGUAGES: tuple[str, ...] = ("en", "hi", "bn", "mr", "te", "ta", "gu", "kn", "ml", "pa", "od")

# Each language named in its own script (FR-002).
NATIVE_NAMES: dict[str, str] = {
    "en": "English",
    "hi": "हिन्दी",
    "bn": "বাংলা",
    "mr": "मराठी",
    "te": "తెలుగు",
    "ta": "தமிழ்",
    "gu": "ગુજરાતી",
    "kn": "ಕನ್ನಡ",
    "ml": "മലയാളം",
    "pa": "ਪੰਜਾਬੀ",
    "od": "ଓଡ଼ିଆ",
}


def is_supported(lang: str) -> bool:
    return lang in SUPPORTED_LANGUAGES
