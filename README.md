# JP Live Radar

An end-to-end Japanese concert intelligence platform that imports artists from public Apple Music playlists, runs an idempotent daily ELT & structured LLM extraction pipeline, routes uncertain detections through a Human-in-the-Loop (HITL) review workflow, and serves verified upcoming live schedules via a web console, email alerts, and a governed MCP server.

> **Core Principle**: *Deterministic first, LLM where ambiguity lives.*

## Architecture Overview

- **Operational Layer (OLTP)**: FastAPI + PostgreSQL 16 + async SQLAlchemy 2.0 + Alembic + Redis/`arq` for playlist imports, tracked artist state, HITL triage, and idempotent notification locks.
- **Analytical Layer (OLAP)**: Apache Airflow (idempotent daily DAGs with retries & backfills) → GCS (daily raw snapshots) → BigQuery (partitioned/clustered tables) → dbt (`stg_` → `int_` → `dim_`/`fct_` → `mart_` + `dbt test`).
- **AI Pipeline**: Deterministic alias pre-filtering → Pydantic Structured Outputs (Gemini Flash) → retrieval-augmented event deduplication → confidence-based HITL routing → Golden Set evaluation & `llm_runs` cost/latency tracking.
- **Interfaces**: Next.js (App Router, TypeScript, Tailwind CSS) console, governed Python MCP server over `mart_*` views, Resend email notifications, and Looker Studio dashboards.

See [docs/DESIGN.md](docs/DESIGN.md) for the full system architecture, database schemas, and data contracts.

## Repository Layout

```text
jp-live-radar/
├── backend/              # FastAPI API, async SQLAlchemy, Alembic, arq worker, tests
├── frontend/             # Next.js (App Router, TypeScript, Tailwind CSS)
├── docs/                 # Architecture & design documentation
├── .github/workflows/    # CI quality gates (ruff, mypy, pytest, eslint, tsc, build)
├── docker-compose.yml    # Local PostgreSQL 16 + Redis 7
├── .env.example          # Environment variable template
└── Makefile              # Common development commands
```

## Quick Start (Local Development)

### Prerequisites
- Python 3.12+ (managed automatically via [uv](https://docs.astral.sh/uv/))
- Node.js 20+ & npm
- Docker / OrbStack (for PostgreSQL 16 and Redis 7)

### 1. Configure Environment & Infrastructure
```bash
cp .env.example .env
make infra-up
```

### 2. Run Backend API & Worker
```bash
cd backend && uv sync
make backend-dev      # FastAPI on http://localhost:8000
make worker-dev       # arq async worker
```

### 3. Run Frontend Console
```bash
cd frontend && npm install
make frontend-dev     # Next.js on http://localhost:3000
```

### 4. Run Quality Checks
```bash
# Backend: lint, type check, tests
cd backend
uv run ruff check app tests alembic
uv run mypy app tests
uv run pytest -v

# Frontend: lint, type check, production build
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```

## Roadmap

- [x] **Slice 0**: Monorepo scaffold, Docker Compose (Postgres + Redis), FastAPI healthchecks, async Alembic, Next.js console, GitHub Actions CI
- [ ] **Slice 1**: Apple Music playlist SSR parser + async LLM artist normalization & alias registry
- [ ] **Slice 2**: Airflow daily DAG + GCS/BigQuery lakehouse + dbt layered models & data quality tests + retrieval-augmented concert extraction
- [ ] **Slice 3**: Human-in-the-Loop (HITL) review queue + idempotent Resend notifications & weekly briefs
- [ ] **Slice 4**: Governed MCP server + Golden Set evaluation gate + Looker Studio observability dashboard
