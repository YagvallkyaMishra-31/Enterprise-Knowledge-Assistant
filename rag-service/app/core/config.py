"""Centralised configuration loaded from environment variables."""

import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    """Application settings sourced from the process environment."""

    OLLAMA_BASE_URL: str = os.getenv("OLLAMA_BASE_URL", "http://ollama:11434")
    DB_HOST: str = os.getenv("DB_HOST", "localhost")
    DB_PORT: int = int(os.getenv("DB_PORT", "5432"))
    DB_NAME: str = os.getenv("DB_NAME", "knowledge_assistant")
    DB_USERNAME: str = os.getenv("DB_USERNAME", "postgres")
    DB_PASSWORD: str = os.getenv("DB_PASSWORD", "postgres")
    INTERNAL_API_KEY: str = os.getenv("INTERNAL_API_KEY", "default-dev-key")
    UPLOAD_ROOT_PATH: str = os.getenv("UPLOAD_ROOT_PATH", "/app/uploads")
    
    RAG_TOP_K: int = int(os.getenv("RAG_TOP_K", "5"))
    RAG_MAX_DISTANCE: float = float(os.getenv("RAG_MAX_DISTANCE", "0.4"))
    OLLAMA_CHAT_MODEL: str = os.getenv("OLLAMA_CHAT_MODEL", "phi3:mini")

    AI_MODE = os.getenv("AI_MODE", "local")
    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
    CF_ACCOUNT_ID = os.getenv("CF_ACCOUNT_ID", "")
    CF_API_TOKEN = os.getenv("CF_API_TOKEN", "")

    @property
    def embedding_model(self):
        return CLOUDFLARE_MODEL if self.AI_MODE == "cloud" else "nomic-embed-text"

    def validate(self):
        import re
        if self.AI_MODE not in ("local", "cloud"):
            raise ValueError("AI_MODE must be local or cloud")
        if self.AI_MODE == "cloud":
            if not self.GROQ_API_KEY.strip() or not self.CF_API_TOKEN.strip():
                raise ValueError("Cloud mode requires Groq and Cloudflare credentials")
            if not re.fullmatch(r"[a-fA-F0-9]{32}", self.CF_ACCOUNT_ID):
                raise ValueError("Invalid Cloudflare account ID")
            if len(self.INTERNAL_API_KEY) < 32:
                raise ValueError("Set a strong internal API key before using cloud mode")


CLOUDFLARE_MODEL = "@cf/baai/bge-base-en-v1.5"
GROQ_MODEL = "openai/gpt-oss-20b"

settings = Settings()
settings.validate()
