"""Deterministic provider for local dev and tests.

`transcribe` accepts either a JSON fixture ({"text", "lang", "confidence", "candidates"}),
which is how the test suite and evals inject "mocked STT" text, or any other bytes, which
yield an empty low-confidence transcript (as real noise would).
"""

import json

from app.speech.provider import Transcript


class FakeSpeechProvider:
    # Not real audio: the app falls back to browser speech synthesis; no ffmpeg needed for JSON clips.
    produces_audio = False
    needs_normalised_audio = False

    async def transcribe(self, audio: bytes, lang_hint: str | None = None) -> Transcript:
        try:
            data = json.loads(audio.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return Transcript(text="", detected_lang=lang_hint, confidence=0.0)
        lang = data.get("lang", lang_hint)
        confidence = float(data.get("confidence", 0.95))
        candidates = [tuple(c) for c in data.get("candidates", [])] or ([(lang, confidence)] if lang else [])
        return Transcript(
            text=data.get("text", ""),
            detected_lang=lang,
            confidence=confidence,
            lang_candidates=[(str(lng), float(score)) for lng, score in candidates],
        )

    async def synthesize(self, text: str, lang: str, voice: str | None = None) -> bytes:
        # Not real audio: the patient app falls back to browser speech synthesis in dev.
        return f"FAKE-AUDIO[{lang}]:{text}".encode()
