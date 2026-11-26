"""AWS Transcribe + Polly adapter: a stub until the Phase 0 bake-off picks a provider (§6.2).
AWS only covers Hindi and English well, so it's an alternative, not the default (§2)."""

from app.speech.provider import Transcript


class AwsProvider:
    produces_audio = True
    needs_normalised_audio = True

    async def transcribe(self, audio: bytes, lang_hint: str | None = None) -> Transcript:
        raise NotImplementedError("AwsProvider is a stub; set PREDOC_SPEECH_PROVIDER=sarvam or fake")

    async def synthesize(self, text: str, lang: str, voice: str | None = None) -> bytes:
        raise NotImplementedError("AwsProvider is a stub; set PREDOC_SPEECH_PROVIDER=sarvam or fake")
