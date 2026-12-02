"""Configuration settings for GeoPulse Hyper-Local Mobility API.

Environment variables are loaded securely; no secrets are ever hardcoded or exposed to clients.
"""

from typing import Literal, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    API_TITLE: str = "GeoPulse Hyper-Local Mobility Analytics API"
    API_VERSION: str = "1.0.0"
    API_DESCRIPTION: str = "Enterprise REST API for retail mobility analytics, store catchment overlaps, and customer cannibalization intelligence."

    # Execution mode: 'mock' (default offline local testing) or 'snowflake'
    DATA_SOURCE_MODE: Literal["mock", "snowflake"] = "mock"

    # Snowflake Connection Parameters (server-side only, populated via environment)
    # Example account identifier format: <org_name>-<account_name> or <account_locator>.<cloud_region>.aws
    SNOWFLAKE_ACCOUNT: Optional[str] = None
    SNOWFLAKE_USER: Optional[str] = None
    SNOWFLAKE_PASSWORD: Optional[str] = None
    SNOWFLAKE_AUTHENTICATOR: str = "OAUTH_AUTHORIZATION_CODE"
    SNOWFLAKE_ROLE: Optional[str] = "GEOPULSE_READ_ONLY"
    SNOWFLAKE_WAREHOUSE: str = "COMPUTE_WH"
    SNOWFLAKE_DATABASE: str = "GEOPULSE_DB"
    SNOWFLAKE_SCHEMA: str = "ANALYTICS"
    SNOWFLAKE_CONNECTION_TIMEOUT: int = 30

    # Local data paths for mock layer
    DATA_DIR: str = "data"

    # CORS Origins for frontend integration
    CORS_ORIGINS: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173", "http://127.0.0.1:5173"]


settings = Settings()
