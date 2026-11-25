# DEVOLUTION

An idle/clicker game about how software engineering devolves, from one tired developer in a basement to an AI that writes code nobody reads.

Click **WRITE CODE** to earn lines of code (LOC). Spend them on interns, developers and AI agents that write code for you while you're away. Watch your **technical debt** grow: every shortcut slows you down until you pay for refactoring.

> **Status:** project kickoff. Nothing is deployed yet. See [`plan.md`](plan.md).

**Live URL:** `TODO(A): https://<prefix>-ui…azurestaticapps.net`

## Architecture

```
 Browser ── static UI (Azure Static Web Apps)
   ├──► progression service (Container App, FastAPI) ── progression DB (Azure SQL serverless)
   │         │ HTTP, only for purchases (2 s timeout)
   └──► catalog service (Container App, FastAPI) ────── catalog DB (Azure SQL serverless)
```

- **progression** owns the game saves, the LOC balance, production, technical debt, eras and purchases.
- **catalog** owns upgrade definitions (full CRUD, editor page in the UI).

Details are in [`docs/spec.md`](docs/spec.md). `TODO(G)`: replace this with a diagram that matches the deployment.

## Run locally

Needs Docker (Docker Desktop on macOS/Windows). From a clean clone:
```bash
cp .env.example .env          # fake local values only
docker compose up --build
# UI: http://localhost:5173   progression: http://localhost:8001/health   catalog: http://localhost:8002/health
```
This starts two SQL Server 2022 containers (one per service), then both services. Each service creates its database on first start (`DB_AUTO_CREATE=true`, local only) and applies its migrations. The first start takes about a minute while SQL Server boots. `docker compose down -v` deletes the local data.

Give Docker at least 5 GB of memory (Settings → Resources): each SQL Server needs 2 GB. On Apple Silicon, turn on *Use Rosetta for x86_64/amd64 emulation* (Settings → General); SQL Server has no arm64 image and crashes under QEMU.

The UI is built once and served by nginx. For frontend work with hot reload, run only the backend in compose and Vite on your machine:
```bash
docker compose up --build progression catalog
cd frontend && npm install && npm run dev   # http://localhost:5173
```

## Run the tests

The CI workflow runs on every push and pull request. Once the service and UI folders exist, it runs Ruff, pytest with 70% domain coverage per service, frontend lint/format/tests/build, dependency audits, and both image builds.

## Reproduce the Azure setup

The one-time resource setup is parameterized in [`infrastructure/azure/provision.sh`](infrastructure/azure/provision.sh). Export the required values in your shell first; never put passwords in the repository. It creates the Log Analytics workspace, ACA environment, two serverless SQL databases, exactly two Container Apps and one Static Web App. The initial Container App image is only a bootstrap placeholder; CD replaces it with the SHA-tagged GHCR images.

The CD workflow expects these GitHub secrets: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_PROGRESSION_APP`, `AZURE_CATALOG_APP`, `AZURE_PROGRESSION_URL`, `AZURE_CATALOG_URL`, and `AZURE_STATIC_WEB_APPS_API_TOKEN`.

## Deployment

Every merge to `main` re-runs CI, pushes `:<sha>` images to GHCR, deploys both
Container Apps and the UI, and waits for both `/health` endpoints to return 200.
Migrations run during service startup before the health endpoint becomes ready.

## Monitoring

Each service writes one JSON line per request to stdout (`svc`, `method`, `path`, `route`, `status`, `duration_ms`; never bodies or headers). The Container Apps environment sends stdout to the Log Analytics workspace `<prefix>-logs`, table `ContainerAppConsoleLogs_CL`.

- **Queries:** [`monitoring/queries.kql`](monitoring/queries.kql): request count, error rate (5xx %), errors by route and status, and p50/p95 latency per service and route, plus the SLO. Paste any of them into the workspace's *Logs* blade.
- **Dashboard:** the Azure Workbook **DEVOLUTION** in the group resource group (Azure portal → Monitor → Workbooks). `provision.sh` creates it from `queries.kql` with [`monitoring/build_workbook.py`](monitoring/build_workbook.py), so the file and the dashboard can't drift apart. CI checks that the file still builds. `TODO(F)`: link to the workbook once it exists.
- **SLO:** over a rolling 7 days, **99% of `GET /games/{game_id}` answer in under 500 ms**. It is measured on the `route` field by the "SLO" query, which shows `met` or `missed`. `/health` is left out of the error rate, latency and SLO, because CD and the cold-start polling hit it while the database is still waking up.

## Team

| Name    | GitHub         | Workstreams |
| ------- | -------------- | ----------- |
| Kiril   | Kiril-P        |             |
| Nicolas | nicolas-gls    |             |
| Declan  | @TODO          |             |
| Georgy  | @TODO          |             |
| Rodrigo | @TODO          |             |
| Will    | kaspersen-will |             |

## Repository docs

- [`AGENTS.md`](AGENTS.md): working rules for humans and AI agents
- [`KICKOFF.md`](KICKOFF.md): the early context files at the root (temporary)
- [`plan.md`](plan.md): scope, work split, timeline
- [`game-design.md`](game-design.md): game concept, eras, upgrades, look and feel
- [`docs/spec.md`](docs/spec.md): API, game rules, data model, conventions
- [`docs/compliance-matrix.md`](docs/compliance-matrix.md): every requirement and its status
- [`docs/decisions.md`](docs/decisions.md), [`docs/data-model.md`](docs/data-model.md), [`docs/scrum/`](docs/scrum/), [`AI_USAGE.md`](AI_USAGE.md)
