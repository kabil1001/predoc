"""SpeechProvider interface (PREDOC_TECHNICAL_SPEC.md §6.1) and the provider factory."""

from dataclasses import dataclass, field
from typing import Protocol


@dataclass(frozen=True)
class Transcript:
    text: str
    detected_lang: str | None
    confidence: float
    # Ranked (lang, score) alternatives, used for the "pick between the top two" fallback (FR-002).
    lang_candidates: list[tuple[str, float]] = field(default_factory=list)


class SpeechProvider(Protocol):
    async def transcribe(self, audio: bytes, lang_hint: str | None = None) -> Transcript: ...

    async def synthesize(self, text: str, lang: str, voice: str | None = None) -> bytes: ...


def build_speech_provider(kind: str, **kwargs: str) -> SpeechProvider:
    if kind == "fake":
        from app.speech.fake import FakeSpeechProvider

        return FakeSpeechProvider()
    if kind == "sarvam":
        from app.speech.sarvam import SarvamProvider

        return SarvamProvider(api_key=kwargs["api_key"], base_url=kwargs["base_url"])
    if kind == "aws":
        from app.speech.aws import AwsProvider

        return AwsProvider()
    raise ValueError(f"unknown speech provider {kind!r}")
