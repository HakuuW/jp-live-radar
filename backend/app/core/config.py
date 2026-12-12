from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"
BACKEND_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(ROOT_ENV_FILE, BACKEND_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "JP Live Radar API"
    app_env: str = "development"
    app_debug: bool = True
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    frontend_origin: str = "http://localhost:3000"

    database_url: str = "postgresql+asyncpg://jpliveradar:jpliveradar@localhost:5432/jpliveradar"
    redis_url: str = "redis://localhost:6379/0"

    gcp_project_id: str = ""
    gcs_raw_bucket: str = ""
    bq_dataset_raw: str = "jp_live_radar_raw"
    bq_dataset_analytics: str = "jp_live_radar_analytics"

    gemini_api_key: str = ""
    gemini_primary_model: str = "gemini-3.8-flash"
    gemini_lite_model: str = "gemini-3.5-flash-lite"

    resend_api_key: str = ""
    resend_from_email: str = "alerts@jpliveradar.local"


@lru_cache
def get_settings() -> Settings:
    return Settings()
