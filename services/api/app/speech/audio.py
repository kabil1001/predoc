"""ffmpeg normalisation to 16 kHz mono WAV before speech-to-text (§6.3; T003). Handles WebM/Opus
from Android Chrome and MP4/AAC from iOS Safari."""

import anyio


class AudioError(Exception):
    pass


async def normalise_16k_mono(data: bytes) -> bytes:
    proc = await anyio.run_process(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"],
        input=data, check=False,
    )
    if proc.returncode != 0 or not proc.stdout:
        raise AudioError("ffmpeg could not decode the clip")
    return proc.stdout
