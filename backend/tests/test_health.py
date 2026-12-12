from unittest.mock import AsyncMock

import pytest
from httpx import ASGITransport, AsyncClient

from app.api import health as health_module
from app.main import app


@pytest.mark.asyncio
async def test_liveness_endpoints() -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for path in ("/health", "/api/health/live"):
            resp = await client.get(path)
            assert resp.status_code == 200
            payload = resp.json()
            assert payload["status"] == "ok"
            assert payload["service"] == "JP Live Radar API"


@pytest.mark.asyncio
async def test_health_and_readiness_when_dependencies_ok(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        health_module,
        "check_database_health",
        AsyncMock(return_value=(True, "connected")),
    )
    monkeypatch.setattr(
        health_module,
        "check_redis_health",
        AsyncMock(return_value=(True, "connected")),
    )

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        health_resp = await client.get("/api/health")
        assert health_resp.status_code == 200
        body = health_resp.json()
        assert body["status"] == "ok"
        assert body["dependencies"]["database"]["status"] == "ok"
        assert body["dependencies"]["redis"]["status"] == "ok"

        ready_resp = await client.get("/api/health/ready")
        assert ready_resp.status_code == 200


@pytest.mark.asyncio
async def test_health_and_readiness_when_degraded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        health_module,
        "check_database_health",
        AsyncMock(return_value=(False, "ConnectionRefusedError")),
    )
    monkeypatch.setattr(
        health_module,
        "check_redis_health",
        AsyncMock(return_value=(True, "connected")),
    )

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        health_resp = await client.get("/api/health")
        assert health_resp.status_code == 200
        body = health_resp.json()
        assert body["status"] == "degraded"
        assert body["dependencies"]["database"]["status"] == "unavailable"
        assert body["dependencies"]["redis"]["status"] == "ok"

        ready_resp = await client.get("/api/health/ready")
        assert ready_resp.status_code == 503
