import asyncio
from typing import Literal

from fastapi import APIRouter, Response, status
from pydantic import BaseModel
from redis.asyncio import Redis

from app.core.config import get_settings
from app.db.session import check_database_health

router = APIRouter(tags=["health"])


class DependencyStatus(BaseModel):
    status: Literal["ok", "unavailable"]
    detail: str


class LiveResponse(BaseModel):
    status: Literal["ok"]
    service: str


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    environment: str
    dependencies: dict[str, DependencyStatus]


async def check_redis_health() -> tuple[bool, str]:
    settings = get_settings()
    client = Redis.from_url(
        settings.redis_url,
        socket_connect_timeout=2,
        socket_timeout=2,
    )
    try:
        async with asyncio.timeout(2.5):
            pong = await client.ping()
        return (True, "connected") if pong else (False, "unexpected ping response")
    except Exception as exc:  # noqa: BLE001
        return False, f"{type(exc).__name__}: {exc}"
    finally:
        await client.aclose()


async def _collect_health() -> HealthResponse:
    settings = get_settings()
    (db_ok, db_detail), (redis_ok, redis_detail) = await asyncio.gather(
        check_database_health(),
        check_redis_health(),
    )
    overall: Literal["ok", "degraded"] = "ok" if (db_ok and redis_ok) else "degraded"
    return HealthResponse(
        status=overall,
        service=settings.app_name,
        environment=settings.app_env,
        dependencies={
            "database": DependencyStatus(
                status="ok" if db_ok else "unavailable",
                detail=db_detail,
            ),
            "redis": DependencyStatus(
                status="ok" if redis_ok else "unavailable",
                detail=redis_detail,
            ),
        },
    )


@router.get("/health", response_model=LiveResponse)
@router.get("/api/health/live", response_model=LiveResponse)
async def liveness() -> LiveResponse:
    settings = get_settings()
    return LiveResponse(status="ok", service=settings.app_name)


@router.get("/api/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return await _collect_health()


@router.get("/api/health/ready", response_model=HealthResponse)
async def readiness(response: Response) -> HealthResponse:
    result = await _collect_health()
    if result.status != "ok":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return result
