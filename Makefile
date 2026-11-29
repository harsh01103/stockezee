.PHONY: install test cov mutate build run web-install web-lint web-types web-test web-build e2e check up down
# ── Python (stockezee package + engine tests) ────────────────────────────────
install:
	pip install -e . pytest pytest-cov build httpx polars numpy
test:
	pytest -q
cov:
	pytest --cov=stockezee --cov-report=term-missing
mutate:
	python mutation_test.py
build:
	python -m build
run:
	uvicorn stockezee.api:app --reload

# ── Web (React app in web/app) ───────────────────────────────────────────────
web-install:
	cd web/app && npm ci
web-lint:
	cd web/app && npm run lint
web-types:
	cd web/app && npm run typecheck && cd .. && npm run typecheck
web-test:
	cd web/app && npm test
web-build:
	cd web/app && npm run build
e2e:
	cd web/app && npm run e2e

# Everything CI runs, locally
check: test web-lint web-types web-test web-build

# ── Docker ───────────────────────────────────────────────────────────────────
up:
	docker compose up --build
down:
	docker compose down
