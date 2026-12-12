# Design Doc: JP Live Radar

> **Overview**: An end-to-end concert intelligence and data platform that tracks Japanese live events for artists imported from Apple Music playlists, combining a cloud data warehouse pipeline with structured LLM extraction, human-in-the-loop verification, and governed self-service access.
>
> **Core Engineering Principle**: *Deterministic first, LLM where ambiguity lives* — handle ingestion, deduplication keys, schema enforcement, and analytical modeling with deterministic SQL/Python, and isolate LLMs to unstructured extraction, cross-lingual entity normalization, and semantic reconciliation backed by evaluation suites.

---

## 1. Scope & Non-Goals

### In Scope
1. **Playlist Ingestion & Artist Tracking**: Paste a public Apple Music playlist URL with a minimum track threshold (default `>= 2`). Parse tracks, normalize artist entities (extracting real vocalists/CVs from anime character credits and expanding multilingual aliases), and maintain a personal tracked-artist roster with manual overrides.
2. **Daily ELT & AI Extraction Pipeline**: Schedule idempotent daily ingestion from Japanese music news feeds (音楽ナタリー RSS + targeted search cold-start for newly tracked artists). Archive immutable raw payloads in GCS, load into BigQuery, run deterministic pre-filtering + Pydantic structured LLM extraction + retrieval-augmented event deduplication, and transform into dimensional marts via dbt.
3. **Human-in-the-Loop (HITL) Review & Alerting**: Automatically publish high-confidence events with verified source quotes; route medium-confidence or update events to a review queue for one-click approval/editing. Deliver idempotent email notifications and weekly summary briefs via Resend.
4. **Self-Service & Agent Access**: Provide a lightweight web console for playlist management, upcoming concert timelines, HITL triage, and pipeline observability, alongside a governed **MCP Server** exposing parameterized queries over `mart_*` views and review workflows.

### Non-Goals (Initial Release)
- Bypassing Apple Music's public SSR 300-track truncation (handled via multi-playlist import or manual additions).
- Scraping heavily protected ticketing portals (e+ / Ticket Pia / Lawson Ticket).
- Automated ticket purchasing or multi-tenant SaaS billing.

---

## 2. Technology Stack

| Layer | Selection | Rationale |
| :--- | :--- | :--- |
| **Operational Store (OLTP)** | PostgreSQL 16 + SQLAlchemy 2.0 (async) + Alembic | Strong relational integrity, low-latency app reads/writes, enforced `UNIQUE` constraints for notification idempotency and HITL review state. |
| **Analytical Lakehouse (OLAP)** | GCS (Raw JSON) + BigQuery (Partitioned & Clustered) | Immutable daily raw archival for replayable backfills; cost-controlled analytical storage and querying for dbt marts, BI, and MCP tools. |
| **Transformation & DQ** | dbt (`dbt-bigquery` in GCP, `dbt-duckdb` for local/CI) | Layered SQL modeling (`stg_` → `int_` → `dim_`/`fct_` → `mart_`), standardized metrics, source freshness, and automated data quality tests. |
| **Orchestration** | Apache Airflow (batch) + Redis/`arq` (interactive) | Airflow owns daily idempotent ELT/AI/dbt DAGs with retries and `logical_date` backfills; `arq` handles low-latency user-triggered playlist syncs. |
| **Backend API** | Python 3.12 + FastAPI + Pydantic v2 | Async-native API layer sharing strict Pydantic schemas with the AI extraction pipeline. |
| **AI / LLM Pipeline** | Gemini Flash series via provider adapter + Structured Outputs | Strong Japanese comprehension, native JSON schema enforcement, retrieval-augmented dedup, Golden Set evals, and full token/latency auditing. |
| **Frontend Console** | Next.js (App Router, TypeScript, Tailwind CSS) | Clean self-service interface for playlist import, concert timeline, HITL review queue, and pipeline health/metrics. |
| **Agent Tooling** | Python MCP Server (FastMCP) | Exposes governed, read-only `mart_*` queries (with source quotes) and audited HITL/artist-management tools to AI clients. |
| **Notifications & BI** | Resend + Looker Studio | Simple transactional email delivery with idempotency keys; zero-cost BI dashboards connected directly to BigQuery marts. |
| **Quality Gates** | GitHub Actions (`ruff`, `mypy`, `pytest`, `eslint`, `tsc`, `dbt test`) | Automated linting, static type checking, unit/data tests, and eval regression checks before merge. |

---

## 3. System Architecture

Interactive app traffic (OLTP) is cleanly separated from scheduled batch data processing (OLAP):

```mermaid
flowchart LR
    User["User / Reviewer"] --> Web["Next.js Console"]
    Agent["MCP Client / Agent"] --> MCP["Governed MCP Server"]

    Web --> API["FastAPI Backend"]
    API --> PG[("PostgreSQL (OLTP)")]
    API --> Redis[("Redis / arq")]
    Redis --> Worker["arq Worker (Playlist Sync)"]
    Worker --> AM["Apple Music SSR"]
    Worker --> PG

    Airflow["Apache Airflow (Daily DAG)"] --> RSS["Natalie RSS & Search"]
    RSS --> GCS[("GCS Raw (dt=YYYY-MM-DD)")]
    GCS --> BQ[("BigQuery")]
    Airflow --> AI["LLM Extract + Retrieval Dedup"]
    AI --> BQ
    AI --> PG
    Airflow --> DBT["dbt build & dbt test"]
    DBT --> BQ
    Airflow --> Mail["Resend (Alerts & Briefs)"]

    MCP --> BQ
    MCP --> PG
    Looker["Looker Studio"] --> BQ
```

### Key Architectural Separation
- **OLTP vs. OLAP**: PostgreSQL owns mutable application state (`playlists`, `user_tracked_artists`, `hitl_reviews`, `notifications` idempotency locks). GCS + BigQuery own append-only raw captures, historical LLM runs, and dbt-curated analytical marts (`dim_*`, `fct_*`, `mart_*`).
- **Interactive Queue vs. Batch Orchestrator**: User-initiated playlist imports run via `arq` for responsive UX; daily ingestion, AI extraction, dbt modeling, data quality checks, and notification dispatch run inside an idempotent Airflow DAG keyed by `logical_date` (`ds`) to support deterministic retries and historical backfills.

---

## 4. Data Modeling

### 4.1 Operational Schema (PostgreSQL — OLTP)
1. **`artists`**: Canonical real artist registry (`id` UUID PK, `canonical_name` UNIQUE, `aliases` JSONB, `last_searched_at`).
2. **`artist_source_mappings`**: Maps external IDs (`apple_artist_id` PK, `raw_name`) to `artists.id` with `is_character_credit` and `normalization_status` (`pending | done | failed`), enabling zero-LLM-cost cache hits and merging character credits with real artist records.
3. **`playlists`**: Imported Apple Music playlists (`id`, `apple_playlist_id` UNIQUE, `source_url`, `title`, `track_threshold`, `total_tracks_parsed`, `sync_status`, `last_synced_at`).
4. **`tracked_artists`**: Active tracking roster (`id`, `artist_id` UNIQUE, `playlist_id`, `track_count`, `source` `playlist | manual`, `is_active`).
5. **`concerts`**: Operational concert records backing the timeline and HITL queue (`id`, `artist_id`, `source_url`, `event_title`, `event_type`, `start_date`, `end_date`, `prefectures` JSONB, `venues` JSONB, `ticket_phase`, `ticket_deadline`, `ticket_url`, `evidence_quote`, `confidence`, `review_status` `auto_approved | pending_review | approved | rejected`, `reviewed_at`, `review_note`).
6. **`notifications`**: Idempotent email delivery ledger (`id`, `concert_id`, `event_kind` `new_concert | ticket_update | weekly_brief`, `status`, `provider_message_id`, `sent_at`) with `UNIQUE(concert_id, event_kind)`.
7. **`llm_runs`**: Operational audit log for every LLM call (`id`, `task_type`, `model`, `prompt_version`, `input_tokens`, `output_tokens`, `estimated_cost_usd`, `latency_ms`, `status`, `error_message`, `created_at`).

### 4.2 Analytical Warehouse & dbt Layers (GCS + BigQuery — OLAP)
- **Raw / Bronze (GCS → BigQuery External/Raw tables)**:
  - `raw_articles` (partitioned by `ingest_date`): immutable RSS entries and article bodies.
  - `raw_llm_extractions` (partitioned by `ingest_date`): verbatim structured LLM outputs and prompt versions.
  - `raw_llm_runs` (partitioned by `run_date`): token usage, latency, and error diagnostics.
- **Staging (`stg_*`)**: Type casting, timestamp normalization (JST/UTC), deduplication of raw loads, and null handling.
- **Intermediate (`int_*`)**:
  - `int_artist_resolved`: Joins source mappings to canonical artists and expands alias lookup arrays.
  - `int_concerts_standardized`: Standardizes Japan's 47 prefectures (`東京都`, `大阪府`, etc.), validates date bounds, computes deterministic dedup keys, and assigns confidence routing tiers.
- **Core Dimensional Models (`dim_*` / `fct_*`)**:
  - `dim_artists`: Canonical artist metadata, character-credit indicator, and active tracking status.
  - `dim_prefectures`: Prefecture-to-region mapping (Kanto, Kansai, Chubu, Kyushu, etc.).
  - `fct_concerts` (partitioned by `start_date`, clustered by `artist_id`): One row per verified concert event with provenance (`source_url`, `evidence_quote`), confidence score, and HITL status.
  - `fct_llm_runs` (partitioned by `run_date`, clustered by `task_type`, `model`): Token, cost, and latency facts.
- **Marts & Semantic Layer (`mart_*`)**:
  - `mart_upcoming_concerts`: Governed source of truth powering the frontend timeline, Looker Studio, and MCP `query_upcoming_concerts`.
  - `mart_ai_pipeline_metrics`: Daily extraction volume, pre-filter rejection ratio, HITL escalation rate, parse error rate, p95 latency, and USD cost per extracted concert.
- **dbt Data Quality Tests**: `not_null`, `unique`, `relationships`, `accepted_values` (47 prefectures, valid `event_type` & `review_status`), source freshness checks, and singular tests (`assert_end_date_gte_start_date`, `assert_published_concert_has_evidence_quote`).

---

## 5. AI Pipeline, Retrieval & HITL Contracts

All LLM calls enforce versioned prompts and Pydantic Structured Outputs:

```python
class ArtistNormalizationResult(BaseModel):
    canonical_name: str               # Official searchable artist/band name, e.g. "中島愛"
    aliases: list[str]                # Japanese, romaji, and common aliases
    is_character_credit: bool         # True if credited as an anime/game character
    reasoning: str

class ExtractedConcert(BaseModel):
    event_title: str
    event_type: Literal["solo_live", "tour", "festival", "unknown"]
    start_date: date | None           # Must be None if absent; never fabricate dates
    end_date: date | None
    prefectures: list[str]            # Standardized Japanese prefectures, e.g. ["東京都"]
    venues: list[str]
    ticket_phase: str | None
    ticket_deadline: datetime | None
    ticket_url: str | None
    evidence_quote: str               # Exact quote from source article proving the event

class ArticleExtractionResult(BaseModel):
    is_upcoming_concert_news: bool    # Filters out past live reports, Blu-ray releases, TV appearances
    rejection_reason: str | None
    concerts: list[ExtractedConcert]
    confidence: float                 # 0.0 - 1.0

class EventDedupDecision(BaseModel):
    decision: Literal["new", "duplicate", "update"]
    matched_concert_id: str | None
    update_summary: str | None        # e.g. "Added Tokyo Dome encore show"
    reasoning: str
```

### Pipeline Stages & Safeguards
1. **Deterministic Pre-Filter**: Match incoming RSS titles/summaries against `canonical_name + aliases` before invoking any LLM, eliminating ~90% of irrelevant articles.
2. **Retrieval-Augmented Event Deduplication**: When an article announces additional dates or ticket phases without repeating full tour metadata, retrieve the top-K existing concert records and prior announcements for that artist (exact artist filter + vector similarity via BigQuery `VECTOR_SEARCH` / `pgvector`) as grounded context for `EventDedupDecision`.
3. **Confidence Routing & Human-in-the-Loop (HITL)**:
   - `confidence >= 0.85` AND deterministic checks pass (`evidence_quote` verified in source text, valid dates) → `auto_approved`.
   - `0.50 <= confidence < 0.85` OR `decision == "update"` OR missing dates → `pending_review` (surfaced in the HITL UI and MCP review tools).
   - `confidence < 0.50` or non-concert news → rejected and logged.
   - Human corrections are recorded as feedback samples to expand the evaluation Golden Set.
4. **Automated Evaluation**: A curated Golden Set (30–50 real Japanese music articles covering solo lives, tours, festivals, live reports, and character credits) measures extraction precision/recall, schema validity, evidence grounding, and cost per article on prompt/model changes.

---

## 6. REST API & MCP Tool Contracts

### REST API (FastAPI)
| Group | Method & Path | Description |
| :--- | :--- | :--- |
| **Health** | `GET /api/health`, `/api/health/live`, `/api/health/ready` | Liveness, dependency diagnostics, and readiness probes |
| **Playlists** | `POST /api/playlists/import`, `GET /api/playlists`, `PATCH /api/playlists/{id}` | Import Apple Music URL, adjust track threshold, trigger resync |
| **Artists** | `GET /api/artists/tracked`, `PATCH /api/artists/tracked/{id}`, `POST /api/artists/manual` | Inspect normalized roster, toggle tracking, manually add artists |
| **Concerts** | `GET /api/concerts` | Query upcoming concerts (filter by prefecture, type, review status) |
| **HITL** | `GET /api/reviews/pending`, `POST /api/reviews/{concert_id}/decision` | List pending extractions with source quotes; approve, edit, or reject |
| **Ops** | `GET /api/metrics/pipeline`, `POST /api/jobs/run-ingest` | Pipeline health/cost metrics and manual ingestion trigger |

### MCP Server Tools (Governed Access)
- `query_upcoming_concerts(artist, prefecture, date_from, date_to, include_festivals)` — Read-only parameterized query against `mart_upcoming_concerts`; always returns `evidence_quote` and `source_url`.
- `get_pipeline_health_and_metrics(days)` — Reads `mart_ai_pipeline_metrics` to surface ingestion anomalies, HITL backlog, latency, and token cost.
- `list_pending_reviews()` & `submit_review_decision(concert_id, decision, note)` — Enables audited HITL review directly from MCP-compatible clients.
- `manage_tracked_artists(action, artist_name)` — Controlled roster updates backed by validation and audit logs.

---

## 7. Key Architectural Trade-offs

1. **Global Artist Scheduling (`O(Unique Artists)`)**: Deduplicating artists globally across playlists keeps external API and LLM costs bounded regardless of playlist overlap.
2. **Two-Stage Funnel (Rule Pre-filter → LLM)**: Deterministic string/alias matching filters out irrelevant music news cheaply before invoking structured LLM extraction.
3. **Hybrid RSS + Cold-Start Search**: Combines low-cost incremental RSS feeds with targeted cold-start search for newly added artists, avoiding brittle scraping of WAF-protected ticketing sites.
4. **Dual-Target dbt Profiles**: Running `dbt-duckdb` locally and in GitHub Actions CI gives fast, zero-cost automated SQL validation while keeping `dbt-bigquery` ready for GCP production deployment.
5. **Governed MCP Tools over Raw Text-to-SQL**: Exposing parameterized tools bound to dbt `mart_*` views guarantees consistent metric definitions, prevents arbitrary SQL injection, and preserves source-of-truth citations.

---

## 8. Implementation Roadmap (Vertical Slices)

- **Slice 0 (Engineering Scaffold & CI)**: Monorepo layout (`backend/`, `frontend/`), `docker-compose.yml` (Postgres + Redis), FastAPI healthchecks, async Alembic setup, `mypy` + `ruff` + `pytest`, and GitHub Actions CI.
- **Slice 1 (Playlist Ingestion + AI Artist Normalization)**: Apple Music public SSR parser → PostgreSQL + raw snapshot storage → `arq` async Gemini Structured Output normalization → frontend tracked-artist management table.
- **Slice 2 (Airflow + GCS/BigQuery + dbt Data Pipeline)**: Idempotent daily Airflow DAG (`logical_date` backfillable) ingesting 音楽ナタリー RSS → GCS Raw → BigQuery → LLM extraction + retrieval-augmented dedup → `dbt build` (`stg_` → `int_` → `dim_`/`fct_` → `mart_`) + `dbt test`.
- **Slice 3 (HITL Review Queue + Notifications)**: Confidence-routed HITL review UI (side-by-side source quote verification + approve/edit/reject) + idempotent Resend email alerts & weekly summary brief.
- **Slice 4 (Governed MCP Server + Eval Suite + Observability)**: FastMCP server over BigQuery marts & HITL tools, Golden Set automated evaluation gate (precision/recall/grounding/cost), and Looker Studio dashboard.
