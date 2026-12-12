.PHONY: infra-up infra-down infra-logs backend-dev worker-dev frontend-dev migrate lint typecheck test

infra-up:
	docker compose up -d

infra-down:
	docker compose down

infra-logs:
	docker compose logs -f

backend-dev:
	cd backend && uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

worker-dev:
	cd backend && uv run arq app.workers.settings.WorkerSettings

frontend-dev:
	cd frontend && npm run dev

migrate:
	cd backend && uv run alembic upgrade head

lint:
	cd backend && uv run ruff check app tests alembic
	cd frontend && npm run lint

typecheck:
	cd backend && uv run mypy app tests
	cd frontend && npx next typegen && npx tsc --noEmit

test:
	cd backend && uv run pytest -v
