from typing import Any

from arq.connections import RedisSettings

from app.core.config import get_settings

settings = get_settings()


async def ping_job(ctx: dict[str, Any]) -> dict[str, str]:
    """Slice 0 smoke job to verify arq worker wiring once Redis is running."""
    return {"status": "pong"}


class WorkerSettings:
    functions = [ping_job]
    redis_settings = RedisSettings.from_dsn(settings.redis_url)
