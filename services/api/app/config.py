"""Runtime configuration, loaded from environment variables (prefix PREDOC_)."""

from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = API_DIR.parents[1]


class Settings(BaseSettings):
    # Real env vars win over services/api/.env (local dev only; gitignored). Deployed envs get
    # secrets from AWS Secrets Manager injected as env vars by ECS (§11), with no file.
    model_config = SettingsConfigDict(env_prefix="PREDOC_", env_file=API_DIR / ".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://localhost/predoc_dev"

    # Speech: "fake" (dev/test), "sarvam", or "aws" (stub). Chosen per environment (§6.1).
    speech_provider: str = "fake"
    sarvam_api_key: SecretStr = SecretStr("")
    sarvam_base_url: str = "https://api.sarvam.ai"

    # Claude (feature 002 turn/summary calls). Accepts the SDK's standard name.
    anthropic_api_key: SecretStr = Field(
        default=SecretStr(""), validation_alias=AliasChoices("ANTHROPIC_API_KEY", "PREDOC_ANTHROPIC_API_KEY")
    )
    anthropic_model: str = "claude-opus-5-5"
    # "auto" = Claude when ANTHROPIC_API_KEY is set, otherwise the offline dev model;
    # "claude" or "offline" force one. Production must run "claude" (Article III needs translation).
    turn_model: str = "auto"

    # Blob storage for audio clips: "local" (dev/test) or "s3".
    blob_store: str = "local"
    local_blob_dir: Path = REPO_ROOT / ".data" / "blobs"
    s3_bucket: str = ""
    s3_kms_key_id: str = ""

    # Fixed prompt audio, pre-synthesised per language (§6.3). CloudFront URL in deployed envs.
    prompt_audio_base_url: str = "/prompt-audio"
    prompt_audio_dir: Path = REPO_ROOT / ".data" / "prompt-audio"

    # Hospital-local time zone; sessions expire at local midnight (FR-009).
    local_timezone: str = "Asia/Kolkata"
    retention_days: int = 180

    # Language detection: below this confidence the patient picks between the top two (FR-002).
    language_confidence_threshold: float = 0.75

    seed_dir: Path = REPO_ROOT / "seed"


@lru_cache
def get_settings() -> Settings:
    return Settings()
