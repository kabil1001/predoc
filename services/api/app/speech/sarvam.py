"""Sarvam AI adapter (primary provider, §2). Endpoint shapes follow Sarvam's public REST API;
verify against the current API reference during the Phase 0 bake-off (§6.2)."""

import base64

import httpx

from app.speech.provider import Transcript

# Sarvam uses BCP-47 codes with the -IN region.
_TO_SARVAM = {
    "en": "en-IN", "hi": "hi-IN", "bn": "bn-IN", "mr": "mr-IN", "te": "te-IN", "ta": "ta-IN",
    "gu": "gu-IN", "kn": "kn-IN", "ml": "ml-IN", "pa": "pa-IN", "od": "od-IN",
}
_FROM_SARVAM = {v: k for k, v in _TO_SARVAM.items()}


class SarvamProvider:
    produces_audio = True
    needs_normalised_audio = True

    def __init__(self, api_key: str, base_url: str, timeout_s: float = 5.0) -> None:
        self._client = httpx.AsyncClient(
            base_url=base_url, headers={"api-subscription-key": api_key}, timeout=timeout_s
        )

    async def transcribe(self, audio: bytes, lang_hint: str | None = None) -> Transcript:
        data = {"model": "saarika:v2.5", "language_code": _TO_SARVAM.get(lang_hint or "", "unknown")}
        resp = await self._client.post(
            "/speech-to-text", data=data, files={"file": ("clip.wav", audio, "audio/wav")}
        )
        resp.raise_for_status()
        body = resp.json()
        lang = _FROM_SARVAM.get(body.get("language_code") or "", lang_hint)
        confidence = float(body.get("language_probability") or (0.9 if lang else 0.0))
        return Transcript(
            text=body.get("transcript", ""),
            detected_lang=lang,
            confidence=confidence,
            lang_candidates=[(lang, confidence)] if lang else [],
        )

    async def synthesize(self, text: str, lang: str, voice: str | None = None) -> bytes:
        payload = {"inputs": [text], "target_language_code": _TO_SARVAM[lang], "model": "bulbul:v2"}
        if voice:
            payload["speaker"] = voice
        resp = await self._client.post("/text-to-speech", json=payload)
        resp.raise_for_status()
        return base64.b64decode(resp.json()["audios"][0])
