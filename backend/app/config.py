import os
from pydantic_settings import BaseSettings
from typing import Optional

class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    PORT: int = 8000
    HOST: str = "0.0.0.0"
    APP_URL: str = "http://localhost:8000"
    FRONTEND_URL: str = "http://localhost:3000"

    # Database
    DATABASE_URL: str = "sqlite+aiosqlite:///./actionshield.db"
    ALEMBIC_DATABASE_URL: str = "sqlite:///./actionshield.db"

    # JWT
    JWT_SECRET: str = "actionshield-super-secret-jwt-key-2026-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # Initial Admin
    INITIAL_ADMIN_EMAIL: str = "admin@actionshield.internal"
    INITIAL_ADMIN_PASSWORD: str = "Admin@ActionShield2026!"
    INITIAL_ADMIN_NAME: str = "Security Administrator"

    # AI Configuration
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_FALLBACK_MODEL: str = "gemini-2.5-flash-lite"
    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: str = "llama-3.3-70b-versatile"

    # Hindsight Memory
    HINDSIGHT_BASE_URL: str = "https://api.hindsight.vectorize.io"
    HINDSIGHT_API_KEY: Optional[str] = None
    HINDSIGHT_BANK_PREFIX: str = "actionshield"
    HINDSIGHT_TIMEOUT_SECONDS: int = 15

    # Deterministic Gateway
    MAX_AUTONOMOUS_PROCUREMENT_USD: float = 5000.00
    BLOCK_DIRECT_FINANCE_TRANSFERS: bool = True

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()
